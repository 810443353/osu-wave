-- Run after support.sql, before enabling the Bybit environment variables.
begin;
alter table public.wave_support
  add column if not exists crypto_amount text,
  drop constraint if exists wave_support_currency_check,
  drop constraint if exists wave_support_provider,
  drop constraint if exists wave_support_crypto_amount;
alter table public.wave_support
  add constraint wave_support_currency_check check(currency in ('USD','EUR','RUB','BTC','ETH','USDT','USDC')),
  add constraint wave_support_crypto_amount check(
    case when currency in ('USD','EUR','RUB') then crypto_amount is null
    else crypto_amount is not null and crypto_amount ~ '^(0|[1-9][0-9]*)[.][0-9]{0,7}[1-9]$' end),
  add constraint wave_support_provider check(reference is null or
    (currency in ('USD','EUR') and reference ~ '^da-[1-9][0-9]*$') or
    (currency='RUB' and reference ~ '^tb-[A-Za-z0-9_-]{6,80}$') or
    (crypto_amount is not null and reference ~ '^bybit-[A-Za-z0-9_-]{1,100}$'));
-- Never give an old amount to a new donor, even after expiry.
create unique index if not exists wave_support_crypto_unique
  on public.wave_support(currency,crypto_amount) where crypto_amount is not null;
commit;
