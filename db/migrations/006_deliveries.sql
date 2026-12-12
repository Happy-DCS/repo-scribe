ALTER TABLE integrations
    ADD COLUMN webhook_url VARCHAR(300) NULL AFTER scopes,
    ADD COLUMN events JSON NULL AFTER webhook_url;

CREATE TABLE IF NOT EXISTS deliveries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    delivery_key CHAR(36) NOT NULL,
    integration_id BIGINT UNSIGNED NOT NULL,
    event VARCHAR(40) NOT NULL,
    payload JSON NOT NULL,
    status VARCHAR(10) NOT NULL,
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    next_attempt_at DATETIME(3) NULL,
    last_status_code INT NULL,
    last_error VARCHAR(300) NULL,
    created_at DATETIME(3) NOT NULL,
    delivered_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_deliveries_key (delivery_key),
    KEY idx_deliveries_due (status, next_attempt_at),
    KEY idx_deliveries_integration (integration_id, created_at),
    CONSTRAINT fk_deliveries_integration FOREIGN KEY (integration_id) REFERENCES integrations (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
