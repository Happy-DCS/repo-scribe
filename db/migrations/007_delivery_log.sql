ALTER TABLE deliveries
    ADD COLUMN log_id BIGINT UNSIGNED NULL AFTER integration_id,
    ADD COLUMN integration_name VARCHAR(60) NULL AFTER log_id,
    ADD KEY idx_deliveries_log (log_id);

UPDATE deliveries d
JOIN integrations i ON i.id = d.integration_id
SET d.log_id = CAST(JSON_UNQUOTE(JSON_EXTRACT(d.payload, '$.data.log.id')) AS UNSIGNED),
    d.integration_name = i.name
WHERE d.event = 'log.created';
