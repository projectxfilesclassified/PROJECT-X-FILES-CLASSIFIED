-- ============================================================================
-- PROJECT X FILES — CLASSIFIED
-- Additive Migration: Master Hosting Protocols & Login Security Telemetry
-- ============================================================================

ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS elevated_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS master_host_protocols (
  id TEXT PRIMARY KEY,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Scheduled forensic infrastructure maintenance in progress. Master Host access remains online.',
  lockdown_level TEXT NOT NULL DEFAULT 'normal',
  allow_self_registration BOOLEAN NOT NULL DEFAULT TRUE,
  allow_demo_quick_login BOOLEAN NOT NULL DEFAULT TRUE,
  enforce_admin_mfa_passkey BOOLEAN NOT NULL DEFAULT FALSE,
  master_key_hash TEXT NOT NULL,
  max_failed_login_attempts INTEGER NOT NULL DEFAULT 5,
  lockout_window_minutes INTEGER NOT NULL DEFAULT 15,
  session_ttl_hours INTEGER NOT NULL DEFAULT 168,
  admin_session_ttl_hours INTEGER NOT NULL DEFAULT 12,
  ip_allowlist JSONB NOT NULL DEFAULT '[]'::jsonb,
  blocked_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  security_headers_enforced BOOLEAN NOT NULL DEFAULT TRUE,
  audit_retention_days INTEGER NOT NULL DEFAULT 90,
  protocol_version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS login_security_events (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  attempted_role TEXT NOT NULL DEFAULT 'unknown',
  outcome TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  protocol_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS login_security_events_email_created_idx
  ON login_security_events (email, created_at);
CREATE INDEX IF NOT EXISTS login_security_events_outcome_idx
  ON login_security_events (outcome);
CREATE INDEX IF NOT EXISTS login_security_events_created_idx
  ON login_security_events (created_at);

ALTER TABLE master_host_protocols ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_security_events ENABLE ROW LEVEL SECURITY;

-- Grant full operational privileges to Supabase service_role (sb_secret_... API access)
-- while keeping anon and authenticated PostgREST roles strictly blocked by RLS.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;

