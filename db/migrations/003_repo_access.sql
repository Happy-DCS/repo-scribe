ALTER TABLE repos
    ADD COLUMN access_status VARCHAR(10) NOT NULL DEFAULT 'ok' AFTER enabled,
    ADD COLUMN access_error VARCHAR(200) NULL AFTER access_status,
    ADD COLUMN access_checked_at DATETIME(3) NULL AFTER access_error;
