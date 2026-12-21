-- Preview 19. Run after preview-library.sql. No per-request log or music metadata.
begin;
create schema if not exists wave_ops;
revoke all on schema wave_ops from public,anon,authenticated;
grant usage on schema wave_ops to service_role;
create table if not exists wave_ops.limits (
  owner text primary key, minute timestamptz not null, reads int not null, writes int not null,
  day date not null, sent bigint not null, added int not null
) with (fillfactor=75);
create table if not exists wave_ops.daily (
  day date not null, shard int not null, reads bigint not null default 0,
  writes bigint not null default 0, blocked bigint not null default 0,
  sent bigint not null default 0, primary key(day,shard)
) with (fillfactor=70);
create table if not exists wave_ops.samples (
  hour timestamptz primary key, db_bytes bigint not null, accounts bigint not null,
  recordings bigint not null, rpc_30d bigint not null, blocked_today bigint not null,
  pruned bigint, level text not null
);
alter table wave_ops.limits enable row level security;
alter table wave_ops.daily enable row level security;
alter table wave_ops.samples enable row level security;
revoke all on all tables in schema wave_ops from public,anon,authenticated;
grant select,insert,update on wave_ops.limits,wave_ops.daily to service_role;

-- Count only new catalog rows, even when two users add the same song.
create or replace function wave_ops.count_added() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform set_config('wave.added',(select count(*)::text from inserted),true);
  return null;
end $$;
revoke all on function wave_ops.count_added() from public,anon,authenticated;
drop trigger if exists wave_count_added on public.wave_recordings;
create trigger wave_count_added after insert on public.wave_recordings
  referencing new table as inserted for each statement execute function wave_ops.count_added();

-- The owner is derived from the verified session by the gateway. One transaction
-- locks the account, reserves a request, does the work and accounts for output.
create or replace function public.wave_request(p_owner text,p_action text,p_base uuid default null,p_rows jsonb default null)
returns bytea language plpgsql volatile security invoker set search_path='' as $$
declare
  m timestamptz:=date_trunc('minute',statement_timestamp());
  d date:=(m at time zone 'UTC')::date;
  w boolean:=p_action in ('save','remove');
  q wave_ops.limits%rowtype;
  answer bytea;
  added int:=0;
  denied boolean;
  sent int;
  bucket integer:=hashtext(p_owner)&15;
begin
  if p_owner is null or p_owner !~ '^[A-Za-z0-9_-]{43}$' or p_action is null
    or p_action not in ('save','remove','wire','sync','load')
    or (p_action='save') is distinct from (p_rows is not null) then raise exception 'invalid request'; end if;
  insert into wave_ops.limits values(p_owner,m,0,0,d,0,0) on conflict do nothing;
  select * into strict q from wave_ops.limits where owner=p_owner for update;
  if q.minute<m then q.minute:=m; q.reads:=0; q.writes:=0; end if;
  if q.day<d then q.day:=d; q.added:=0; q.sent:=0; end if;
  denied:=case when w then q.writes>=8 else q.reads>=30 end;
  if not denied then
    if w then
      q.writes:=q.writes+1;
      begin
        perform public.wave_store(p_owner,p_rows);
        if p_action='save' then
          added:=current_setting('wave.added')::int;
          if q.added+added>75000 then raise exception using errcode='W0029'; end if;
          q.added:=q.added+added;
        end if;
        answer:='K'::bytea;
      exception when sqlstate 'W0029' then
        -- Roll back only this write, never replace the previous library.
        denied:=true; answer:='D'::bytea;
      end;
    else
      q.reads:=q.reads+1;
      if q.sent>=33554432 then
        denied:=true; answer:='D'::bytea;
      else
        answer:=case p_action
          when 'wire' then public.wave_wire(p_owner,p_base)
          when 'sync' then 'J'::bytea||convert_to(public.wave_sync(p_owner,p_base)::text,'UTF8')
          else 'J'::bytea||convert_to(public.wave_load(p_owner)::text,'UTF8') end;
        sent:=octet_length(answer);
        -- Reserve headroom on Free for headers and other project traffic.
        -- 16 independent shards x 250 MB over the current and previous 30 UTC
        -- dates. One-byte revision replies remain usable at the soft limit.
        if sent>1 then
          perform pg_advisory_xact_lock(192729,bucket);
          denied:=q.sent+sent>33554432 or
            (select coalesce(sum(t.sent),0) from wave_ops.daily t
               where t.shard=bucket and t.day>=d-30)+sent>250000000;
        end if;
        if denied then
          answer:='D'::bytea;
        else q.sent:=q.sent+sent; end if;
      end if;
    end if;
    update wave_ops.limits set minute=q.minute,reads=q.reads,writes=q.writes,
      day=q.day,sent=q.sent,added=q.added where owner=p_owner;
  end if;
  answer:=coalesce(answer,'R'::bytea);
  sent:=octet_length(answer);
  insert into wave_ops.daily as t(day,shard,reads,writes,blocked,sent)
    values(d,bucket,(not w and not denied)::int,(w and not denied)::int,denied::int,sent)
    on conflict(day,shard) do update set reads=t.reads+excluded.reads,writes=t.writes+excluded.writes,
      blocked=t.blocked+excluded.blocked,sent=t.sent+excluded.sent;
  return answer;
end $$;
revoke execute on function public.wave_request(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wave_request(text,text,uuid,jsonb) to service_role;

create or replace function wave_ops.sample(clean boolean default false) returns void
language plpgsql security invoker set search_path='' as $$
declare
  h timestamptz:=date_trunc('hour',now());
  d date:=(h at time zone 'UTC')::date;
  bytes bigint; traffic bigint; denied bigint; removed bigint;
  severity text;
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
  severity:=case when bytes>=450000000 or traffic>=4500000000 then 'critical'
    when bytes>=350000000 or traffic>=3500000000 then 'warning' else 'ok' end;
  insert into wave_ops.samples as s values(h,bytes,(select count(*) from public.wave_shelves),
    (select count(*) from public.wave_recordings),traffic,denied,removed,severity)
    on conflict(hour) do update set db_bytes=excluded.db_bytes,accounts=excluded.accounts,
      recordings=excluded.recordings,rpc_30d=excluded.rpc_30d,blocked_today=excluded.blocked_today,
      pruned=coalesce(excluded.pruned,s.pruned),level=excluded.level;
  if severity<>'ok' then
    raise warning 'osu!wave Preview 19 %: database % bytes, 30d RPC bodies % bytes',severity,bytes,traffic;
  end if;
end $$;
revoke all on function wave_ops.sample(boolean) from public,anon,authenticated,service_role;
select wave_ops.sample(false);
notify pgrst,'reload schema';
commit;
