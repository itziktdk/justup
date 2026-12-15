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