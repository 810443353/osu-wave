-- Supabase only. Execute as the project database owner.
begin;
create extension if not exists pg_cron;
select cron.schedule('wave-preview19-monitor','7 * * * *','select wave_ops.sample(false)');
select cron.schedule('wave-preview19-clean','23 3 * * *',$job$
  set local statement_timeout='45s';
  select wave_ops.sample(true);
  delete from cron.job_run_details where jobid in (
    select jobid from cron.job where jobname in ('wave-preview19-monitor','wave-preview19-clean')
  ) and end_time<now()-interval '14 days';
$job$);
commit;
