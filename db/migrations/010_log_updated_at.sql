ALTER TABLE logs
    ADD COLUMN updated_at DATETIME(3) NULL AFTER created_at;
