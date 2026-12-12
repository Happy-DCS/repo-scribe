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
    enabled TINYINT(1) NOT NULL DEFAULT 1,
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

CREATE TABLE IF NOT EXISTS app_settings (
    id TINYINT UNSIGNED NOT NULL,
    claude_enabled TINYINT(1) NOT NULL DEFAULT 1,
    claude_priority TINYINT UNSIGNED NOT NULL DEFAULT 1,
    anthropic_api_key_encrypted VARCHAR(1024) NULL,
    claude_model_log VARCHAR(60) NOT NULL DEFAULT 'claude-sonnet-5-5',
    claude_model_notes VARCHAR(60) NOT NULL DEFAULT 'claude-haiku-5-5',
    openai_enabled TINYINT(1) NOT NULL DEFAULT 0,
    openai_priority TINYINT UNSIGNED NOT NULL DEFAULT 2,
    openai_api_key_encrypted VARCHAR(1024) NULL,
    openai_model_log VARCHAR(100) NULL,
    openai_model_notes VARCHAR(100) NULL,
    local_enabled TINYINT(1) NOT NULL DEFAULT 0,
    local_priority TINYINT UNSIGNED NOT NULL DEFAULT 3,
    local_base_url VARCHAR(300) NULL,
    local_api_key_encrypted VARCHAR(1024) NULL,
    local_model_log VARCHAR(100) NULL,
    local_model_notes VARCHAR(100) NULL,
    updated_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
