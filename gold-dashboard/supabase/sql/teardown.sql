-- Removes the database side of Gold Macro Intelligence. Nothing outside the `gold` schema is touched.
-- The storage bucket and the edge function are removed by `npm run teardown` (scripts/teardown.mjs).
select cron.unschedule(jobname) from cron.job where jobname in ('gold-live', 'gold-daily', 'gold-macro', 'gold-reports', 'gold-schedule', 'gold-prune');
drop schema if exists gold cascade;
