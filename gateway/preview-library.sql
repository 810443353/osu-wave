begin;
-- Retain pre-catalog snapshots until the next successful sync or delete.
create table if not exists public.wave_preview_library (
  owner text primary key check (owner ~ '^[A-Za-z0-9_-]{43}$'),
  blob text not null check (octet_length(blob) <= 4194304),
  updated_at timestamptz not null default now()
);
create table if not exists public.wave_recordings (
  id integer generated always as identity primary key,
  payload bytea not null unique check (octet_length(payload) between 42 and 2442)
);
create table if not exists public.wave_shelves (
  owner text primary key check (owner ~ '^[A-Za-z0-9_-]{43}$'),
  recordings integer[] not null,
  difficulties integer[] not null,
  updated_at timestamptz not null default now(),
  check (cardinality(recordings) = cardinality(difficulties) and cardinality(recordings) <= 50000)
);
alter table public.wave_preview_library enable row level security;
alter table public.wave_recordings enable row level security;
alter table public.wave_shelves enable row level security;
revoke all on public.wave_preview_library, public.wave_recordings, public.wave_shelves from public, anon, authenticated;
grant select,insert,update,delete on public.wave_preview_library, public.wave_recordings, public.wave_shelves to service_role;
revoke all on sequence public.wave_recordings_id_seq from public, anon, authenticated;
grant usage on sequence public.wave_recordings_id_seq to service_role;

-- Only positional edits, never a second copy of the user's songs.
alter table public.wave_shelves add column if not exists revision uuid not null default gen_random_uuid();
create table if not exists public.wave_edits (
  owner text not null references public.wave_shelves(owner) on delete cascade,
  base uuid not null,
  target uuid not null,
  step bigint generated always as identity,
  runs integer[] not null check(cardinality(runs)<=512),
  primary key(owner,base)
);
alter table public.wave_edits enable row level security;
revoke all on public.wave_edits from public, anon, authenticated;
grant select,insert,delete on public.wave_edits to service_role;
revoke all on sequence public.wave_edits_step_seq from public, anon, authenticated;
grant usage on sequence public.wave_edits_step_seq to service_role;

-- Single owner order is retained. The common difficulty lives on the recording.
-- Two or three bytes per id in normal use, four after identity 16777215.
lock table public.wave_shelves,public.wave_recordings in share row exclusive mode;
alter table public.wave_recordings add column if not exists usual integer;
alter table public.wave_shelves add column if not exists packed bytea;
alter table public.wave_shelves add column if not exists overrides integer[] not null default '{}';

-- An expression index avoids storing a second copy of every title and artist.
-- Equality on the full payload is still mandatory, including after a conflict.
create unique index if not exists wave_payload_key on public.wave_recordings (sha256(payload));
alter table public.wave_recordings drop constraint if exists wave_recordings_payload_key;

create or replace function public.wave_pack(ids integer[], codes integer[])
returns table(data bytea, changes integer[])
language sql stable security invoker set search_path = '' as $$
  with w as (select case when max(i)>16777215 then 4 when max(i)>65535 then 3 else 2 end as width from unnest(ids) i)
  -- Sparse pairs for a handful of differences. With many differences use
  -- the native null bitmap and only four bytes per non-default code.
  select substr(int4send(w.width),4) || coalesce(a.data,''::bytea),
    case when cardinality(a.changes)*16>cardinality(ids) then a.dense
         else coalesce(a.changes,'{}'::integer[]) end
  from w cross join lateral (
    select string_agg(substr(int4send(x.id),5-w.width),''::bytea order by x.n) as data,
      array_agg(array[x.n::int,x.code] order by x.n) filter(where x.code is distinct from c.usual) as changes,
      array_agg(nullif(x.code,c.usual) order by x.n) as dense
    from unnest(ids,codes) with ordinality as x(id,code,n)
    join public.wave_recordings c on c.id=x.id
  ) a
$$;

-- Detoast the packed list once. Reading every byte directly from a TOAST
-- pointer otherwise fetches the same chunks thousands of times per login.
create or replace function public.wave_ids(data bytea) returns integer[]
language plpgsql immutable strict security invoker set search_path = '' as $$
declare
  buf bytea := data || ''::bytea;
  width integer := get_byte(buf,0);
begin
  return array(
    select get_byte(buf,i+width-1) | (get_byte(buf,i+width-2)<<8)
      | case when width>=3 then get_byte(buf,i+width-3)<<16 else 0 end
      | case when width=4 then get_byte(buf,i)<<24 else 0 end
    from generate_series(1,octet_length(buf)-1,width) i order by i
  );
end
$$;

-- Expand only sparse exceptions. NULLs in dense lists mean the recording's
-- usual difficulty. Reading a toasted array by index in a loop is expensive.
create or replace function public.wave_codes(changes integer[],total integer) returns integer[]
language plpgsql immutable strict security invoker set search_path = '' as $$
declare codes integer[]; pair integer[];
begin
  if array_ndims(changes) is distinct from 2 then return changes; end if;
  codes:=array_fill(null::integer,array[total]);
  foreach pair slice 1 in array changes loop
    codes[pair[1]]:=pair[2];
  end loop;
  return codes;
end $$;
revoke all on function public.wave_codes(integer[],integer) from public,anon,authenticated;
grant execute on function public.wave_codes(integer[],integer) to service_role;

create or replace function public.wave_rows(data bytea, changes integer[])
returns table(id integer,code integer,n integer)
language sql stable security invoker set search_path = '' as $$
  select x.id,coalesce(x.override_code,c.usual),x.n::int
  from unnest(public.wave_ids(data),public.wave_codes(changes,(octet_length(data)-1)/get_byte(data,0)))
    with ordinality as x(id,override_code,n)
  join public.wave_recordings c on c.id=x.id
$$;
revoke execute on function public.wave_pack(integer[],integer[]),public.wave_ids(bytea),public.wave_rows(bytea,integer[]) from public,anon,authenticated;
grant execute on function public.wave_pack(integer[],integer[]),public.wave_ids(bytea),public.wave_rows(bytea,integer[]) to service_role;

-- Migration is checked twice inside this transaction. Never discard an
-- unconverted list, or change a revision held by a phone during conversion.
drop trigger if exists wave_shelf_changed on public.wave_shelves;
do $convert$
begin
  if exists(select from public.wave_shelves where packed is null) then
    update public.wave_recordings c set usual=d.code from (
      select id,mode() within group(order by case when code<0 then ~code else code end) as code
      from public.wave_shelves s,unnest(s.recordings,s.difficulties) x(id,code)
      where s.packed is null group by id
    ) d where c.id=d.id and c.usual is null;
    update public.wave_shelves s set (packed,overrides)=(select * from public.wave_pack(s.recordings,s.difficulties))
      where packed is null;
    if exists(select from public.wave_shelves s where cardinality(s.recordings)>0 and
      (s.recordings is distinct from public.wave_ids(s.packed) or s.difficulties is distinct from
        array(select r.code from public.wave_rows(s.packed,s.overrides) r order by r.n))) then
      raise exception 'Cannot round-trip shelf';
    end if;
    update public.wave_shelves set recordings='{}',difficulties='{}' where cardinality(recordings)>0;
  end if;
end $convert$;
alter table public.wave_shelves alter column packed set not null;

-- A pair (start, length) copies a one-based range. Zero means new rows.
create or replace function public.wave_runs(positions integer[]) returns integer[]
language sql immutable security invoker set search_path = '' as $$
  with marks as (
    select n,p,lag(p) over(order by n) as prev from unnest(positions) with ordinality as x(p,n)
  ), groups as (
    select n,p,sum(case when (p=0 and prev=0) or (prev>0 and p=prev+1) then 0 else 1 end)
      over(order by n) as g from marks
  ), spans as (
    select g,min(p) as first_pos,count(*)::integer as len from groups group by g
  )
  select coalesce(array_agg(v order by g,i),'{}')
    from spans cross join lateral unnest(array[first_pos,len]) with ordinality as x(v,i)
$$;

-- A trigger keeps revision and edits atomic even when an older gateway writes.
create or replace function public.wave_record_edit() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  patch integer[];
begin
  if (new.packed,new.overrides) is not distinct from (old.packed,old.overrides) then
    new.revision:=old.revision;
    return new;
  end if;
  new.revision:=gen_random_uuid();
  select public.wave_runs(coalesce(array_agg(coalesce(b.pos,0) order by a.n),'{}'))
    into patch
    from public.wave_rows(new.packed,new.overrides) as a(id,code,n)
    left join (
      select id,code,min(n)::integer as pos
      from public.wave_rows(old.packed,old.overrides) as o(id,code,n)
      group by id,code
    ) b using(id,code);
  if cardinality(patch)>512 then
    delete from public.wave_edits where owner=old.owner;
  else
    insert into public.wave_edits(owner,base,target,runs) values(old.owner,old.revision,new.revision,patch);
    delete from public.wave_edits where owner=old.owner and step in
      (select step from public.wave_edits where owner=old.owner order by step desc offset 16);
  end if;
  return new;
end $$;
create trigger wave_shelf_changed before update on public.wave_shelves
  for each row execute function public.wave_record_edit();

-- Null deletes a shelf. An empty array keeps an empty library.
create or replace function public.wave_store(p_owner text,p_rows jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  items bytea[];
  codes integer[];
  ids integer[];
begin
  perform pg_advisory_xact_lock_shared(192727,19);
  perform pg_advisory_xact_lock(192728,hashtext(p_owner));
  delete from public.wave_preview_library where owner=p_owner;
  if p_rows is null then
    delete from public.wave_shelves where owner=p_owner;
    return;
  end if;
  if jsonb_array_length(p_rows)>50000 then raise exception 'library too large'; end if;
  select coalesce(array_agg(decode(r->>0,'base64') order by n),'{}'),
         coalesce(array_agg((r->>1)::integer order by n),'{}')
    into items,codes from jsonb_array_elements(p_rows) with ordinality as x(r,n);
  if array_position(codes,null) is not null then raise exception 'invalid difficulty'; end if;
  -- Skip known records before allocating sequence numbers. Consistent insert
  -- order avoids deadlocks between simultaneous imports of overlapping sets.
  insert into public.wave_recordings(payload,usual)
    select x.item,min(case when x.code<0 then ~x.code else x.code end) from unnest(items,codes) as x(item,code)
    where not exists (select 1 from public.wave_recordings c where sha256(c.payload)=sha256(x.item) and c.payload=x.item)
    group by x.item order by x.item on conflict do nothing;
  select coalesce(array_agg(c.id order by x.n),'{}') into ids
    from unnest(items) with ordinality as x(item,n)
    join public.wave_recordings c on sha256(c.payload)=sha256(x.item) and c.payload=x.item;
  if cardinality(ids)<>cardinality(items) then raise exception 'incomplete library'; end if;
  insert into public.wave_shelves as s(owner,recordings,difficulties,packed,overrides)
    select p_owner,'{}','{}',data,changes from public.wave_pack(ids,codes)
    on conflict(owner) do update set packed=excluded.packed,overrides=excluded.overrides,updated_at=now()
    where (s.packed,s.overrides) is distinct from (excluded.packed,excluded.overrides);
end $$;

-- One scalar result, independent of the PostgREST table row limit.
create or replace function public.wave_load(p_owner text) returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(
    (select json_build_object('items',coalesce((
      select json_agg(json_build_array(replace(encode(c.payload,'base64'),chr(10),''),x.code) order by x.n)
      from public.wave_rows(s.packed,s.overrides) as x(id,code,n)
      join public.wave_recordings c on c.id=x.id
    ),'[]'::json)) from public.wave_shelves s where s.owner=p_owner),
    (select json_build_object('legacy',blob) from public.wave_preview_library where owner=p_owner),
    '{}'::json
  )
$$;

-- Compose only the changes since the phone's revision. No removed metadata
-- leaves Postgres, even if a phone missed multiple intermediate updates.
create or replace function public.wave_sync(p_owner text,p_base uuid) returns json
language plpgsql stable security invoker set search_path = '' as $$
declare
  shelf public.wave_shelves%rowtype;
  cursor_id uuid:=p_base;
  patch integer[];
  positions integer[];
  next_positions integer[];
  i integer;
  first_pos integer;
  len integer;
  additions json;
begin
  select * into shelf from public.wave_shelves where owner=p_owner;
  if not found then return public.wave_load(p_owner); end if;
  if shelf.revision=p_base then return json_build_object('same',true); end if;
  for hop in 1..16 loop
    exit when cursor_id is null or cursor_id=shelf.revision;
    select runs,target into patch,cursor_id from public.wave_edits where owner=p_owner and base=cursor_id;
    exit when not found;
    next_positions:='{}';
    for i in 1..cardinality(patch) by 2 loop
      first_pos:=patch[i];
      len:=patch[i+1];
      if first_pos=0 then
        next_positions:=next_positions||array_fill(0,array[len]);
      elsif positions is null then
        next_positions:=next_positions||array(select generate_series(first_pos,first_pos+len-1));
      else
        next_positions:=next_positions||positions[first_pos:first_pos+len-1];
      end if;
    end loop;
    positions:=next_positions;
  end loop;
  if cursor_id is distinct from shelf.revision or cardinality(positions)<>(octet_length(shelf.packed)-1)/get_byte(shelf.packed,0) then
    return json_build_object('revision',shelf.revision,'items',public.wave_load(p_owner)->'items');
  end if;
  select coalesce(json_agg(json_build_array(replace(encode(c.payload,'base64'),chr(10),''),x.code) order by x.n),'[]'::json)
    into additions
    from public.wave_rows(shelf.packed,shelf.overrides) x
    join public.wave_recordings c on c.id=x.id where positions[x.n]=0;
  return json_build_object('revision',shelf.revision,'base',p_base,'total',cardinality(positions),
    'runs',public.wave_runs(positions),'items',additions);
end $$;
revoke execute on function public.wave_sync(text,uuid),public.wave_runs(integer[]),public.wave_record_edit() from public,anon,authenticated;
grant execute on function public.wave_sync(text,uuid),public.wave_runs(integer[]),public.wave_record_edit() to service_role;

-- Single byte status, or a revision + repeated length/code/payload records.
-- Sparse deltas keep the existing JSON contract with a one-byte prefix.
create or replace function public.wave_wire(p_owner text,p_base uuid) returns bytea
language plpgsql stable security invoker set search_path = '' as $$
declare
  s public.wave_shelves%rowtype;
  result bytea;
  ids integer[];
begin
  select * into s from public.wave_shelves where owner=p_owner;
  if not found then return 'J'::bytea || convert_to(public.wave_load(p_owner)::text,'UTF8'); end if;
  if s.revision=p_base then return 'S'::bytea; end if;
  if p_base is not null and exists(select from public.wave_edits where owner=p_owner and base=p_base) then
    return 'J'::bytea || convert_to(public.wave_sync(p_owner,p_base)::text,'UTF8');
  end if;
  -- Read payload and default difficulty together, one lookup per track.
  ids:=public.wave_ids(s.packed);
  select string_agg(int2send(octet_length(c.payload)::smallint)||int4send(coalesce(x.code,c.usual))||c.payload,
                    ''::bytea order by x.n)
    into result from unnest(ids,public.wave_codes(s.overrides,cardinality(ids)))
      with ordinality as x(id,code,n) join public.wave_recordings c on c.id=x.id;
  return 'F'::bytea || uuid_send(s.revision) || int4send(cardinality(ids)) || coalesce(result,''::bytea);
end $$;
revoke execute on function public.wave_wire(text,uuid) from public,anon,authenticated;
grant execute on function public.wave_wire(text,uuid) to service_role;

-- Run during maintenance, never from a phone. Wait for in-flight writers.
create or replace function public.wave_prune() returns bigint
language plpgsql security invoker set search_path = '' as $$
declare removed bigint;
begin
  perform pg_advisory_xact_lock(192727,19);
  delete from public.wave_recordings c where not exists (
    select 1 from (select distinct unnest(public.wave_ids(packed)) as id from public.wave_shelves) live where live.id=c.id
  );
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke execute on function public.wave_store(text,jsonb), public.wave_load(text), public.wave_prune() from public, anon, authenticated;
grant execute on function public.wave_store(text,jsonb), public.wave_load(text) to service_role;
notify pgrst,'reload schema';
commit;
