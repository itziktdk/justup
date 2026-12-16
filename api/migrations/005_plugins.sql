CREATE TABLE IF NOT EXISTS plugin_oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'microsoft')),
  code_verifier text NOT NULL,
  return_to text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS plugin_oauth_states_expires_idx ON plugin_oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS user_plugin_connections (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'microsoft')),
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'revoked', 'error')),
  scopes text[] NOT NULL DEFAULT '{}',
  account_hint text,
  refresh_token_enc text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS assistant_plugin_settings (
  assistant_id uuid NOT NULL REFERENCES assistants(id) ON DELETE CASCADE,
  plugin_key text NOT NULL CHECK (plugin_key IN ('web_browsing', 'google', 'microsoft')),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assistant_id, plugin_key)
);

CREATE INDEX IF NOT EXISTS assistant_plugin_settings_assistant_idx ON assistant_plugin_settings(assistant_id);

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plugins_synced_at timestamptz;