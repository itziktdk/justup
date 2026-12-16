param keyVaultName string

@secure()
param sessionSecret string

resource kv 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: keyVaultName
}

resource sessionSecretRes 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'session-hmac-secret'
  properties: {
    value: sessionSecret
  }
}

@description('Shared secret for tenant-router → API plugin broker (auto-generated).')
resource pluginBrokerSecretRes 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'plugin-broker-internal-secret'
  properties: {
    value: uniqueString(kv.id, 'plugin-broker-v1', sessionSecret)
  }
}

@description('OAuth app placeholders — replace values manually in Key Vault after app registration.')
resource googleOauthClientIdRes 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'google-oauth-client-id'
  properties: {
    value: 'OWNER_MUST_REPLACE'
  }
}

resource googleOauthClientSecretRes 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'google-oauth-client-secret'
  properties: {
    value: 'OWNER_MUST_REPLACE'
  }
}

resource msOauthClientIdRes 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'ms-oauth-client-id'
  properties: {
    value: 'OWNER_MUST_REPLACE'
  }
}

resource msOauthClientSecretRes 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'ms-oauth-client-secret'
  properties: {
    value: 'OWNER_MUST_REPLACE'
  }
}