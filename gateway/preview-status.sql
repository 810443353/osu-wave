-- After catalog-storage.sql. Owner only. Run in Supabase SQL Editor. No tokens, addresses or track titles.
with vercel_usage as (
  select coalesce(sum(blob_transfer),0) as transferred,coalesce(sum(blob_puts),0) as puts,
         coalesce(sum(blob_gets),0) as gets
  from wave_ops.daily where day >= (now() at time zone 'UTC')::date-30
), usage as (
  select coalesce(sum(sent),0) as bytes,coalesce(sum(reads),0) as reads,
         coalesce(sum(writes),0) as writes,coalesce(sum(blocked),0) as blocked
  from wave_ops.daily where day >= (now() at time zone 'UTC')::date-29
), hottest as (
  select coalesce(max(used),0) as peak from (
    select sum(sent) as used from wave_ops.daily
    where day >= (now() at time zone 'UTC')::date-30 group by shard
  ) by_shard
), files as (
  select coalesce(sum(bytes+case when state='pending' then 24576 else delta_bytes end),0) as held,
    coalesce(sum(bytes+delta_bytes) filter(where state='active'),0) as live,
    count(*) filter(where state='retired') as retired
  from wave_ops.files
), jobs as (
  select max(end_time) filter(where jobname='wave-preview19-monitor' and status='succeeded') monitor_ok,
    max(end_time) filter(where jobname='wave-preview19-clean' and status='succeeded') clean_ok,
    count(*) filter(where status='failed' and start_time>now()-interval '24 hours') errors_24h
  from cron.job_run_details join cron.job using(jobid) where jobname like 'wave-preview19-%'
), metrics as (
  select pg_database_size(current_database()) as db, max(hour) as sampled,
    max(hour) filter(where pruned is not null) as last_prune,
    coalesce(sum(pruned) filter(where hour>now()-interval '7 days'),0) as removed_7d
  from wave_ops.samples
)
select case when held>=1425000000 or transferred>=7600000000 or puts>=76000 or gets>=237500 or db>=450000000 or peak>=237500000 or bytes>=4500000000 then 'critical'
            when held>=1200000000 or transferred>=6400000000 or puts>=64000 or gets>=200000 or db>=350000000 or peak>=200000000 or bytes>=3500000000 or errors_24h>0 or
              monitor_ok is null or monitor_ok<now()-interval '90 minutes' or
              last_prune is null or last_prune<now()-interval '27 hours' then 'warning'
            else 'ok' end as health,
  round(db/1000000.0,2) as postgres_mb,round(held/1000000.0,2) as storage_reserved_mb,
  round(live/1000000.0,2) as storage_live_mb,retired,
  round(transferred/1000000.0,3) as blob_read_mb_31d,puts as blob_puts_reserved,gets as blob_gets_reserved,
  round(bytes/1000000.0,3) as rpc_body_mb_30d,
  round(100.0*peak/250000000,2) as busiest_shard_percent_31d,
  reads as reads_30d,writes as writes_30d,blocked as db_blocked_30d,
  (select count(*) from public.wave_shelves)+(select count(*) from wave_ops.cloud) as accounts,
  (select count(*) from public.wave_recordings)+(select coalesce(sum(tracks),0) from wave_ops.cloud) as recordings,
  sampled,monitor_ok,clean_ok,last_prune,removed_7d,errors_24h
from usage cross join hottest cross join jobs cross join metrics cross join files cross join vercel_usage;
