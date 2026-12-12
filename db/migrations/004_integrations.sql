CREATE TABLE IF NOT EXISTS integrations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    token_encrypted VARCHAR(1024) NOT NULL,
    token_hint VARCHAR(8) NOT NULL,
    scopes JSON NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    last_used_at DATETIME(3) NULL,
    token_issued_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_integrations_token_hash (token_hash)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
