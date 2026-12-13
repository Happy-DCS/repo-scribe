CREATE TABLE IF NOT EXISTS github_account (
    id TINYINT UNSIGNED NOT NULL,
    github_user_id BIGINT UNSIGNED NOT NULL,
    github_login VARCHAR(39) NOT NULL,
    access_token_encrypted VARCHAR(1024) NOT NULL,
    linked_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS repos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    github_repo_id BIGINT UNSIGNED NOT NULL,
    full_name VARCHAR(140) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    plan_text TEXT NULL,
    plan_revision INT UNSIGNED NOT NULL DEFAULT 0,
    plan_updated_at DATETIME(3) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    access_status VARCHAR(10) NOT NULL DEFAULT 'ok',
    access_error VARCHAR(200) NULL,
    access_checked_at DATETIME(3) NULL,
    last_logged_sha VARCHAR(40) NULL,
    last_logged_at DATETIME(3) NULL,
    last_checked_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_repos_github_repo_id (github_repo_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    repo_id BIGINT UNSIGNED NOT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'dev',
    title VARCHAR(100) NOT NULL,
    tags JSON NOT NULL,
    body TEXT NOT NULL,
    period VARCHAR(20) NOT NULL,
    base_sha VARCHAR(40) NOT NULL,
    head_sha VARCHAR(40) NOT NULL,
    removed_commits JSON NULL,
    cost_usd DECIMAL(10, 6) NOT NULL DEFAULT 0,
    delivered_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_logs_repo_created (repo_id, created_at),
    CONSTRAINT fk_logs_repo FOREIGN KEY (repo_id) REFERENCES repos (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS log_commits (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    log_id BIGINT UNSIGNED NOT NULL,
    sha VARCHAR(40) NOT NULL,
    title VARCHAR(500) NOT NULL,
    description TEXT NULL,
    author VARCHAR(100) NOT NULL,
    committed_at DATETIME(3) NOT NULL,
    files JSON NULL,
    removed_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_log_commits_log_sha (log_id, sha),
    KEY idx_log_commits_sha (sha),
    CONSTRAINT fk_log_commits_log FOREIGN KEY (log_id) REFERENCES logs (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS runs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    repo_id BIGINT UNSIGNED NOT NULL,
    mode VARCHAR(10) NOT NULL,
    trigger_source VARCHAR(10) NOT NULL,
    status VARCHAR(10) NOT NULL,
    base_sha VARCHAR(40) NULL,
    result JSON NULL,
    error VARCHAR(1000) NULL,
    created_at DATETIME(3) NOT NULL,
    started_at DATETIME(3) NULL,
    finished_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    KEY idx_runs_status (status, created_at),
    KEY idx_runs_repo (repo_id, created_at),
    CONSTRAINT fk_runs_repo FOREIGN KEY (repo_id) REFERENCES repos (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS llm_usage (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    feature VARCHAR(40) NOT NULL,
    model VARCHAR(60) NOT NULL,
    repo_id BIGINT UNSIGNED NULL,
    input_tokens INT UNSIGNED NOT NULL,
    output_tokens INT UNSIGNED NOT NULL,
    cache_creation_input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
    cache_read_input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
    cost_usd DECIMAL(10, 6) NULL,
    stop_reason VARCHAR(30) NULL,
    created_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_llm_usage_created (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS integrations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    token_encrypted VARCHAR(1024) NOT NULL,
    token_hint VARCHAR(8) NOT NULL,
    scopes JSON NOT NULL,
    webhook_url VARCHAR(300) NULL,
    events JSON NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    last_used_at DATETIME(3) NULL,
    token_issued_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_integrations_token_hash (token_hash)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS preferences (
    name VARCHAR(40) NOT NULL,
    value VARCHAR(200) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deliveries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    delivery_key CHAR(36) NOT NULL,
    integration_id BIGINT UNSIGNED NOT NULL,
    log_id BIGINT UNSIGNED NULL,
    integration_name VARCHAR(60) NULL,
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
    KEY idx_deliveries_log (log_id),
    CONSTRAINT fk_deliveries_integration FOREIGN KEY (integration_id) REFERENCES integrations (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
