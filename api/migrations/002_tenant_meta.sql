ALTER TABLE tenants ADD COLUMN IF NOT EXISTS gateway_token_enc text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS router_path text;
CREATE UNIQUE INDEX IF NOT EXISTS channels_assistant_type_uidx ON channels(assistant_id, type);