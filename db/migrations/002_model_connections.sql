CREATE TABLE IF NOT EXISTS model_connections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    kind VARCHAR(10) NOT NULL,
    name VARCHAR(60) NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    priority INT UNSIGNED NOT NULL,
    api_key_encrypted VARCHAR(1024) NULL,
    base_url VARCHAR(300) NULL,
    model_log VARCHAR(100) NULL,
    model_notes VARCHAR(100) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_model_connections_priority (priority)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

DROP TABLE IF EXISTS app_settings;
