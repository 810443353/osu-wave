-- Apply once after preview-library.sql and preview-ops.sql. Additive only.
-- Private Vercel Blob holds catalog data. SQL holds ownership, version and positional references.
begin;
create table if not exists wave_ops.files (
  id uuid primary key default gen_random_uuid(),
  owner text not null check (owner ~ '^[A-Za-z0-9_-]{43}$'),
  bytes int not null check(bytes between 1 and 4194304),
  digest text not null check(digest ~ '^[a-f0-9]{64}$'),
  state text not null check(state in ('pending','active','retired')),
  expires timestamptz not null default (now()+interval '2 minutes')
);
create unique index if not exists wave_files_owner on wave_ops.files(owner,state) where state<>'retired';
create table if not exists wave_ops.cloud (
  owner text primary key,
  revision uuid not null references wave_ops.files(id),
  tracks int not null check(tracks between 0 and 50000),
  blocks json not null check (octet_length(blocks::text)<=100000)
);
create index if not exists wave_cloud_revision on wave_ops.cloud(revision);
create table if not exists wave_ops.patches (
  owner text not null references wave_ops.cloud(owner) on delete cascade,
  base uuid not null, target uuid not null, patch json not null check(octet_length(patch::text)<=32768),
  primary key(owner,base)
);
-- A store must never be repointed while there are files in another backend.
-- The old staging schema was installed but no private objects were uploaded.
alter table wave_ops.files add column if not exists backend text;
do $backend$
begin
  if exists(select from wave_ops.files where backend is distinct from 'vercel') then
    raise exception 'Existing objects require a separate migration';
  end if;
  if to_regprocedure('public.wave_catalog(text,text,uuid,jsonb)') is not null then
    revoke execute on function public.wave_catalog(text,text,uuid,jsonb) from service_role;
  end if;
end $backend$;
alter table wave_ops.files alter column backend set not null;
alter table wave_ops.files add column if not exists legacy_revision uuid;
alter table wave_ops.files add column if not exists delta_bytes int not null default 0 check(delta_bytes between 0 and 24576);
alter table wave_ops.files add column if not exists delta_digest text check(delta_digest ~ '^[a-f0-9]{64}$');
alter table wave_ops.daily add column if not exists blob_transfer bigint not null default 0;
alter table wave_ops.daily add column if not exists blob_puts int not null default 0;
alter table wave_ops.daily add column if not exists blob_gets int not null default 0;
alter table wave_ops.files enable row level security;
alter table wave_ops.cloud enable row level security;
alter table wave_ops.patches enable row level security;
revoke all on wave_ops.files,wave_ops.cloud,wave_ops.patches from public,anon,authenticated;
grant select,insert,update,delete on wave_ops.files,wave_ops.cloud,wave_ops.patches to service_role;

-- The server owns the object names. A replacement becomes visible only after a
-- successful upload. An expired transaction can never activate an old object.
create or replace function public.wave_blob_catalog(p_owner text,p_action text,p_base uuid default null,p_rows jsonb default null)
returns bytea language plpgsql volatile security invoker set search_path='' as $$
declare
  m timestamptz:=date_trunc('minute',statement_timestamp());
  d date:=(m at time zone 'UTC')::date;
  bucket integer:=hashtext(p_owner)&15;
  q wave_ops.limits%rowtype;
  current_file wave_ops.files%rowtype;
  pending wave_ops.files%rowtype;
  answer bytea;
  building boolean:=p_action='prepare';
  reading boolean:=p_action in ('wire','load');
  denied boolean:=false;
  cost integer:=0;
  transfer integer:=0;
  puts integer:=0;
  gets integer:=0;
  old_revision uuid;
  delta jsonb;
  used bigint;
  prior uuid;
  history json[];
  step wave_ops.patches%rowtype;
  garbage uuid[];
  patch_bytes integer;
begin
  if p_owner is null or p_owner !~ '^[A-Za-z0-9_-]{43}$' or p_action is null
    or p_action not in ('prepare','commit','remove','wire','load','collect','ack') then
    raise exception 'invalid request';
  end if;
  if p_action='collect' then
    -- Reclaim abandoned uploads only after the commit lease has expired.
    update wave_ops.files set state='retired' where state='pending' and expires<now()-interval '2 minutes';
    select array(select f.id from wave_ops.files f where f.state='retired' and f.expires<=now()
      order by (f.owner=p_owner) desc,f.expires limit 32) into garbage;
    return 'G'::bytea||convert_to(to_json(garbage)::text,'UTF8');
  elsif p_action='ack' then
    delete from wave_ops.files where state='retired' and expires<=now() and id in
      (select value::uuid from jsonb_array_elements_text(p_rows));
    return 'K'::bytea;
  end if;

  perform pg_advisory_xact_lock(192730,hashtext(p_owner));
  select * into current_file from wave_ops.files where owner=p_owner and state='active';
  if reading and current_file.id is null then
    -- Return a full first snapshot even to phones holding a legacy revision.
    -- The gateway can then migrate it without a second PC upload.
    return public.wave_request(p_owner,'wire',null);
  end if;
  if p_action='commit' then
    select * into pending from wave_ops.files where owner=p_owner and state='pending'
      and id=p_base and expires>now() for update;
    if not found or current_file.id is distinct from (p_rows->>'previous')::uuid then return 'R'::bytea; end if;
    -- Recheck the version under the same lock used by legacy PC saves and deletes.
    perform pg_advisory_xact_lock_shared(192727,19);
    perform pg_advisory_xact_lock(192728,hashtext(p_owner));
    select revision into old_revision from public.wave_shelves where owner=p_owner;
    if pending.legacy_revision is distinct from old_revision then return 'R'::bytea; end if;
    if (p_rows->'verified'->>'size')::int is distinct from pending.bytes
        or (p_rows->'verified'->>'hash') is distinct from pending.digest then raise exception 'unverified upload'; end if;
    delta:=p_rows->'verified'->'delta';
    if (p_rows->>'patch' is not null and (p_rows->'patch')-array['runs','total']<>'{}'::jsonb)
        or ((delta->>'size') is null)<>(delta->>'hash' is null) then raise exception 'invalid edit'; end if;
    update wave_ops.files set state='retired' where id=current_file.id;
    update wave_ops.files set state='active',expires=now(),legacy_revision=null,
      delta_bytes=coalesce((delta->>'size')::int,0),delta_digest=delta->>'hash' where id=p_base;
    insert into wave_ops.cloud(owner,revision,tracks,blocks)
      values(p_owner,p_base,(p_rows->>'count')::int,p_rows->'blocks')
      on conflict(owner) do update set revision=p_base,tracks=excluded.tracks,blocks=excluded.blocks;

    patch_bytes:=octet_length((p_rows->'patch')::text);
    if current_file.id is not null and p_rows->>'patch' is not null and patch_bytes<=32768 then
      -- Bound history by both age in revisions and total bytes, even after reorders.
      delete from wave_ops.patches where owner=p_owner and base in (
        select base from (
          with recursive past as (
            select a.base,1 as depth,octet_length(a.patch::text)+patch_bytes as bytes
              from wave_ops.patches a where a.owner=p_owner and a.target=current_file.id
            union all
            select a.base,past.depth+1,past.bytes+octet_length(a.patch::text)
              from past join wave_ops.patches a on a.owner=p_owner and a.target=past.base where past.depth<16
          ) select base,depth,bytes from past
        ) h where h.depth>=16 or h.bytes>32768
      );
      insert into wave_ops.patches(owner,base,target,patch) values(p_owner,current_file.id,p_base,p_rows->'patch');
    else
      delete from wave_ops.patches where owner=p_owner;
    end if;
    perform public.wave_store(p_owner,null);
    return 'K'::bytea;
  end if;

  insert into wave_ops.limits values(p_owner,m,0,0,d,0,0) on conflict do nothing;
  select * into strict q from wave_ops.limits where owner=p_owner for update;
  if q.minute<m then q.minute:=m; q.reads:=0; q.writes:=0; end if;
  if q.day<d then q.day:=d; q.added:=0; q.sent:=0; end if;
  if (reading and q.reads>=30) or (not reading and q.writes>=8) then
    answer:='R'::bytea; denied:=true;
  elsif p_action='remove' then
    q.writes:=q.writes+1;
    delete from wave_ops.cloud where owner=p_owner;
    update wave_ops.files set state='retired',expires=case when state='pending' then expires else now() end
      where owner=p_owner;
    perform public.wave_store(p_owner,null);
    answer:='K'::bytea;
  elsif building then
    q.writes:=q.writes+1;
    select revision into old_revision from public.wave_shelves where owner=p_owner;
    if p_base is not null and (old_revision is distinct from p_base or current_file.id is not null) then
      answer:='R'::bytea; denied:=true;
    elsif current_file.digest=p_rows->>'hash' then
      answer:='K'::bytea;
    else
      update wave_ops.files set state='retired',expires=now()+interval '2 minutes'
        where owner=p_owner and state='pending' and expires<=now();
      if exists(select from wave_ops.files where owner=p_owner and state='pending') then
        answer:='R'::bytea; denied:=true;
      else
        -- Include pending and not-yet-deleted objects in the reservation.
        perform pg_advisory_xact_lock(192729,bucket);
        perform pg_advisory_xact_lock(192731,1);
        select coalesce(sum(bytes+case when state='pending' then 24576 else delta_bytes end),0)
          into used from wave_ops.files;
        if used+(p_rows->>'size')::int+24576>1500000000 or pg_database_size(current_database())>450000000 then
          answer:='C'::bytea; denied:=true;
        else
          insert into wave_ops.files(owner,bytes,digest,state,legacy_revision,backend)
            values(p_owner,(p_rows->>'size')::int,p_rows->>'hash','pending',old_revision,'vercel') returning * into pending;
          -- Charge before returning a lease. A failed transfer still consumes its allowance.
          puts:=case when current_file.id is null then 1 else 2 end;
          gets:=puts;
          if current_file.id is null then transfer:=pending.bytes; gets:=gets+1; end if;
          answer:='P'::bytea||convert_to(json_build_object('id',pending.id,'previous',current_file.id,
            'blocks',(select blocks from wave_ops.cloud where owner=p_owner))::text,'UTF8');
        end if;
      end if;
    end if;
  elsif reading then
    q.reads:=q.reads+1;
    if p_base=current_file.id then answer:='S'::bytea;
    else
      prior:=p_base;
      if prior is not null then
        for i in 1..16 loop
          select * into step from wave_ops.patches where owner=p_owner and base=prior;
          exit when not found;
          history:=array_append(history,step.patch);
          prior:=step.target;
          exit when prior=current_file.id;
        end loop;
      end if;
      if prior=current_file.id then
        transfer:=case when cardinality(history)=1 then current_file.delta_bytes else current_file.bytes end;
        answer:='T'::bytea||convert_to(json_build_object('revision',prior,'chain',history,
          'hash',current_file.digest,'size',current_file.bytes,'delta_size',current_file.delta_bytes,
          'delta_hash',current_file.delta_digest)::text,'UTF8');
      else
        transfer:=current_file.bytes;
        answer:='B'::bytea||convert_to(json_build_object('revision',current_file.id,
          'hash',current_file.digest,'size',current_file.bytes)::text,'UTF8');
      end if;
    end if;
  end if;
  cost:=octet_length(answer);
  if reading and transfer>0 then gets:=1; end if;
  if cost>1 then
    perform pg_advisory_xact_lock(192729,bucket);
    -- Rolling application ceilings, separate from team-level Vercel billing.
    if puts+gets>0 then
      perform pg_advisory_xact_lock(192731,1);
      if (select coalesce(sum(t.blob_transfer),0)+transfer>8000000000
            or coalesce(sum(t.blob_puts),0)+puts>80000 or coalesce(sum(t.blob_gets),0)+gets>250000
            from wave_ops.daily t where t.day>=d-30) then denied:=true; end if;
    end if;
    if denied or q.sent+cost+transfer>33554432 or
      (select coalesce(sum(t.sent),0) from wave_ops.daily t where t.shard=bucket and t.day>=d-30)+cost>250000000 then
      if building then delete from wave_ops.files where id=pending.id; end if;
      denied:=true; answer:='D'::bytea; cost:=1; transfer:=0; gets:=0; puts:=0;
    else
      q.sent:=q.sent+cost+transfer;
      if reading and transfer>0 and current_file.expires<now()+interval '30 seconds' then
        update wave_ops.files set expires=now()+interval '60 seconds' where id=current_file.id;
      end if;
    end if;
  end if;
  update wave_ops.limits set minute=q.minute,reads=q.reads,writes=q.writes,
    day=q.day,sent=q.sent,added=q.added where owner=p_owner;
  insert into wave_ops.daily as t(day,shard,reads,writes,blocked,sent,blob_transfer,blob_puts,blob_gets)
    values(d,bucket,(reading and not denied)::int,(not reading and not denied)::int,denied::int,cost,transfer,puts,gets)
    on conflict(day,shard) do update set reads=t.reads+excluded.reads,writes=t.writes+excluded.writes,
      blocked=t.blocked+excluded.blocked,sent=t.sent+excluded.sent,
      blob_transfer=t.blob_transfer+excluded.blob_transfer,blob_puts=t.blob_puts+excluded.blob_puts,blob_gets=t.blob_gets+excluded.blob_gets;
  return answer;
end $$;
revoke all on function public.wave_blob_catalog(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wave_blob_catalog(text,text,uuid,jsonb) to service_role;
create or replace function wave_ops.sample(clean boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare
  h timestamptz:=date_trunc('hour',now());
  d date:=(h at time zone 'UTC')::date;
  bytes bigint; traffic bigint; denied bigint; removed bigint;
  severity text; held bigint;
begin
  if clean then
    -- Do not queue behind active uploads. A skipped run leaves pruned null.
    if pg_try_advisory_xact_lock(192727,19) then removed:=public.wave_prune(); end if;
    delete from wave_ops.limits where day<d-1;
    delete from wave_ops.daily where day<d-34;
    delete from wave_ops.samples where hour<h-interval '31 days';
  end if;
  bytes:=pg_database_size(current_database());
  select coalesce(sum(sent),0),coalesce(sum(blocked) filter(where day=d),0)
    into traffic,denied from wave_ops.daily where day>=d-29;
  select coalesce(sum(f.bytes+f.delta_bytes),0) into held from wave_ops.files f;
  severity:=case when held>=1425000000 or bytes>=450000000 or traffic>=4500000000 then 'critical'
    when held>=1200000000 or bytes>=350000000 or traffic>=3500000000 then 'warning' else 'ok' end;
  insert into wave_ops.samples as s values(h,bytes,(select count(*) from public.wave_shelves)+(select count(*) from wave_ops.cloud),
    (select count(*) from public.wave_recordings)+(select coalesce(sum(tracks),0) from wave_ops.cloud),traffic,denied,removed,severity)
    on conflict(hour) do update set db_bytes=excluded.db_bytes,accounts=excluded.accounts,
      recordings=excluded.recordings,rpc_30d=excluded.rpc_30d,blocked_today=excluded.blocked_today,
      pruned=coalesce(excluded.pruned,s.pruned),level=excluded.level;
  if severity<>'ok' then
    raise warning 'osu!wave Connect %: database % bytes, 30d RPC bodies % bytes',severity,bytes,traffic;
  end if;
end $$;
revoke all on function wave_ops.sample(boolean) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;

