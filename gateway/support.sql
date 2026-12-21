-- Apply once to the private preview database. Only the server can record payments.
begin;
create table public.wave_support (
  code text primary key check(code ~ '^WAVE-[A-F0-9]{20}$'),
  owner text not null check(owner ~ '^[A-Za-z0-9_-]{43}$'),
  osu_id bigint not null check(osu_id>0),
  currency text not null check(currency in ('USD','EUR','RUB')),
  minimum_cents bigint not null constraint wave_support_minimum check(minimum_cents >= case currency when 'RUB' then 15000 else 150 end),
  cents bigint not null check(cents>=minimum_cents),
  created_at timestamptz not null default now(),
  reference text unique,
  confirmed_at timestamptz,
  check((reference is null)=(confirmed_at is null)),
  constraint wave_support_provider check(reference is null or (currency in ('USD','EUR') and reference ~ '^da-[1-9][0-9]*$')
    or (currency='RUB' and reference ~ '^tb-[A-Za-z0-9_-]{6,80}$'))
);
create index if not exists wave_support_lookup on public.wave_support(owner,created_at desc);
alter table public.wave_support enable row level security;
revoke all on public.wave_support from anon,authenticated,public,service_role;
grant select,insert,update on public.wave_support to service_role;
create table public.wave_da_channel (
  id bigint primary key check(id>0),
  code text unique not null check(code='tohru1221'),
  sealed text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.wave_da_channel enable row level security;
revoke all on public.wave_da_channel from anon,authenticated,public,service_role;
grant select,insert,update on public.wave_da_channel to service_role;
commit;
