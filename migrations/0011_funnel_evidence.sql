-- Keep the original opt-in checkout attempt after the billing slot is retired.
CREATE TABLE remix_funnel_checkout_links (
  slot_attempt TEXT PRIMARY KEY,
  funnel_attempt TEXT NOT NULL,
  session_id TEXT UNIQUE
);

-- Historical payment_success included renewals. Only versioned, server-written
-- rows qualify. The public collector does not accept the evidence marker.
-- No row means no evidence, not an observed zero. Do not zero-fill this view.
CREATE VIEW shipsite_billing_funnel_evidence AS
SELECT occurred_at, name AS event, path,
       CASE WHEN json_extract(props, '$.probe') = 1 THEN 'qa' ELSE 'real' END AS traffic,
       json_extract(props, '$.plan') AS plan,
       json_extract(props, '$.attempt') AS checkout_attempt,
       json_extract(props, '$.purchase_ref') AS purchase_ref,
       json_extract(props, '$.feature') AS feature,
       json_extract(props, '$.step') AS unavailable_step
FROM shipsite_events
WHERE name IN ('checkout_created', 'payment_success', 'paid_use_success', 'billing_evidence_gap')
  AND json_extract(props, '$.billing_evidence_version') = 1;
