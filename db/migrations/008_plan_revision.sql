ALTER TABLE repos
    ADD COLUMN plan_revision INT UNSIGNED NOT NULL DEFAULT 0 AFTER plan_text,
    ADD COLUMN plan_updated_at DATETIME(3) NULL AFTER plan_revision;
