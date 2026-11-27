CREATE TABLE IF NOT EXISTS apis (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    url TEXT NOT NULL UNIQUE,
    check_interval INTEGER NOT NULL DEFAULT 60
        CHECK (check_interval BETWEEN 30 AND 86400),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS api_logs (
    id SERIAL PRIMARY KEY,
    api_id INTEGER NOT NULL
        REFERENCES apis(id) ON DELETE CASCADE,
    status_code INTEGER,
    response_time DOUBLE PRECISION,
    status VARCHAR(10) NOT NULL
        CHECK (status IN ('UP', 'DOWN')),
    error_message TEXT,
    checked_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_api_logs_history
ON api_logs (api_id, checked_at DESC);