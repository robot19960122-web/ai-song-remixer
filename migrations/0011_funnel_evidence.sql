-- Preserve the original browser attempt across login, Stripe idempotency retries, and checkout reuse.
ALTER TABLE remix_checkout ADD COLUMN measurement_journey TEXT;

-- Only the Worker can set server_evidence. Historical payment_success rows
-- included renewals, and public events with matching names are not evidence.
CREATE VIEW shipsite_funnel_server_evidence AS
SELECT id, name, occurred_at, props,
       CASE WHEN json_extract(props, '$.probe') = 1 THEN 'qa' ELSE 'real' END AS traffic,
       json_extract(props, '$.journey') AS journey,
       json_extract(props, '$.checkout_ref') AS checkout_ref,
       json_extract(props, '$.entitlement_ref') AS entitlement_ref
FROM shipsite_events
WHERE json_extract(props, '$.server_evidence') = 'billing_v1'
  AND name IN ('checkout_created', 'payment_success', 'paid_feature_used', 'billing_evidence_gap');

-- Positive counts are observed lower bounds, not a promise of complete coverage.
-- A missing row or NULL count is not an observed zero. A reader must treat a
-- missing/unreadable view as unavailable and must not coalesce these counts.
CREATE VIEW shipsite_funnel_server_daily AS
WITH days AS (
  SELECT DISTINCT substr(occurred_at, 1, 10) AS day_utc,
         CASE WHEN json_extract(props, '$.probe') = 1 THEN 'qa' ELSE 'real' END AS traffic
  FROM shipsite_events
), stages(name) AS (
  VALUES ('checkout_created'), ('checkout_page_opened'), ('payment_success'), ('paid_feature_used')
), counts AS (
  SELECT substr(occurred_at, 1, 10) AS day_utc, traffic, name, count(*) AS observed_count
  FROM shipsite_funnel_server_evidence WHERE name <> 'billing_evidence_gap' GROUP BY 1, 2, 3
), gaps AS (
  SELECT DISTINCT substr(occurred_at, 1, 10) AS day_utc, traffic, json_extract(props, '$.stage') AS name
  FROM shipsite_funnel_server_evidence WHERE name = 'billing_evidence_gap'
)
SELECT d.day_utc, d.traffic, s.name, c.observed_count,
       CASE WHEN s.name = 'checkout_page_opened' THEN 'unobservable'
            WHEN g.name IS NOT NULL THEN 'write_gap'
            WHEN c.observed_count IS NOT NULL THEN 'observed_lower_bound'
            ELSE 'no_evidence' END AS coverage
FROM days d CROSS JOIN stages s
LEFT JOIN counts c ON c.day_utc = d.day_utc AND c.traffic = d.traffic AND c.name = s.name
LEFT JOIN gaps g ON g.day_utc = d.day_utc AND g.traffic = d.traffic AND g.name = s.name;
