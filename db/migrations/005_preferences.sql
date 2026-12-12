CREATE TABLE IF NOT EXISTS preferences (
    name VARCHAR(40) NOT NULL,
    value VARCHAR(200) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
