-- The existing primary key enforces idempotency for site_visit; no historical rows are changed.
CREATE VIEW IF NOT EXISTS shipsite_daily_visits AS
SELECT substr(occurred_at, 1, 10) AS day_utc,
       CASE WHEN json_extract(props, '$.probe') IS NULL THEN 'real' ELSE 'qa' END AS traffic,
       COUNT(*) AS visits
FROM shipsite_events
WHERE name = 'site_visit' AND id GLOB 'evt_visit_*'
GROUP BY 1, 2;
