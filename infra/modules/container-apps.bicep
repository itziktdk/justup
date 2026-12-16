param location string
param prefix string
param tags object
param caeSubnetId string
param logAnalyticsId string
param appInsightsConnectionString string
param acrLoginServer string
param acrName string
param openAiEndpoint string
param openAiDeployment string
param imageName string
param imageTag string
param keyVaultName string = ''
param postgresHost string = ''
param postgresDatabase string = 'justup'
param enableDatabase bool = false
param tenantRouterUrl string = ''

var caeName = 'cae-${prefix}-prod'
var keyVaultBaseUrl = 'https://${keyVaultName}${environment().suffixes.keyvaultDns}/secrets/'
var appName = 'ca-${prefix}-api'
var apiIdentityName = 'id-${prefix}-api-acr'

resource apiIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: apiIdentityName
  location: location
}

resource kv 'Microsoft.KeyVault/vaults@2023-07-01' existing = if (enableDatabase && !empty(keyVaultName)) {
  name: keyVaultName
}

resource kvSecretsUser 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (enableDatabase && !empty(keyVaultName)) {
  name: guid(subscription().id, resourceGroup().name, keyVaultName, apiIdentityName, 'kv-secrets-user')
  scope: kv!
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
    principalId: apiIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Telegram bot tokens: API writes Key Vault secrets (setSecret).
resource kvSecretsOfficer 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (enableDatabase && !empty(keyVaultName)) {
  name: guid(subscription().id, resourceGroup().name, keyVaultName, apiIdentityName, 'kv-secrets-officer')
  scope: kv!
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7')
    principalId: apiIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource cae 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: caeName
  location: location
  tags: tags
  properties: {
    vnetConfiguration: {
      infrastructureSubnetId: caeSubnetId
      internal: true
    }
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: reference(logAnalyticsId, '2023-09-01').customerId
        sharedKey: listKeys(logAnalyticsId, '2023-09-01').primarySharedKey
      }
    }
    zoneRedundant: false
  }
}

resource apiApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: appName
  location: location
  tags: tags
  identity: {
    type: 'SystemAssigned, UserAssigned'
    userAssignedIdentities: {
      '${apiIdentity.id}': {}
    }
  }
  dependsOn: [
    acrPull
    ...(enableDatabase && !empty(keyVaultName) ? [
      kvSecretsUser
      kvSecretsOfficer
    ] : [])
  ]
  properties: {
    managedEnvironmentId: cae.id
    configuration: {
      ingress: {
        // External ingress on internal CAE: published on env internal LB (VNet/APIM, not public internet).
        external: true
        targetPort: 8080
        transport: 'http'
        allowInsecure: true
      }
      registries: [
        {
          server: acrLoginServer
          identity: apiIdentity.id
        }
      ]
      secrets: enableDatabase
        ? [
            {
              name: 'postgres-password'
              keyVaultUrl: '${keyVaultBaseUrl}postgres-admin-password'
              identity: apiIdentity.id
            }
            {
              name: 'session-secret'
              keyVaultUrl: '${keyVaultBaseUrl}session-hmac-secret'
              identity: apiIdentity.id
            }
            {
              name: 'plugin-broker-secret'
              keyVaultUrl: '${keyVaultBaseUrl}plugin-broker-internal-secret'
              identity: apiIdentity.id
            }
            {
              name: 'plugin-token-enc-key'
              keyVaultUrl: '${keyVaultBaseUrl}plugin-token-enc-key'
              identity: apiIdentity.id
            }
            {
              name: 'google-oauth-client-id'
              keyVaultUrl: '${keyVaultBaseUrl}google-oauth-client-id'
              identity: apiIdentity.id
            }
            {
              name: 'google-oauth-client-secret'
              keyVaultUrl: '${keyVaultBaseUrl}google-oauth-client-secret'
              identity: apiIdentity.id
            }
            {
              name: 'ms-oauth-client-id'
              keyVaultUrl: '${keyVaultBaseUrl}ms-oauth-client-id'
              identity: apiIdentity.id
            }
            {
              name: 'ms-oauth-client-secret'
              keyVaultUrl: '${keyVaultBaseUrl}ms-oauth-client-secret'
              identity: apiIdentity.id
            }
          ]
        : []
    }
    template: {
      containers: [
        {
          name: 'api'
          image: '${acrLoginServer}/${imageName}:${imageTag}'
          resources: {
            cpu: json('0.5')
            memory: '1Gi'
          }
          env: concat(
            [
              {
                name: 'PORT'
                value: '8080'
              }
              {
                name: 'GITHUB_SHA'
                value: imageTag
              }
              {
                name: 'AZURE_OPENAI_ENDPOINT'
                value: openAiEndpoint
              }
              {
                name: 'AZURE_OPENAI_DEPLOYMENT'
                value: openAiDeployment
              }
              {
                name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
                value: appInsightsConnectionString
              }
              {
                name: 'NODE_ENV'
                value: 'production'
              }
            ],
            !empty(keyVaultName)
              ? [
                  {
                    name: 'KEY_VAULT_NAME'
                    value: keyVaultName
                  }
                ]
              : [],
            enableDatabase
              ? [
                  {
                    name: 'DATABASE_ENABLED'
                    value: 'true'
                  }
                  {
                    name: 'POSTGRES_HOST'
                    value: postgresHost
                  }
                  {
                    name: 'POSTGRES_USER'
                    value: 'justupadmin'
                  }
                  {
                    name: 'POSTGRES_DB'
                    value: postgresDatabase
                  }
                  {
                    name: 'POSTGRES_SSL'
                    value: 'true'
                  }
                  {
                    name: 'POSTGRES_PASSWORD'
                    secretRef: 'postgres-password'
                  }
                  {
                    name: 'SESSION_SECRET'
                    secretRef: 'session-secret'
                  }
                  {
                    name: 'PLUGIN_BROKER_SECRET'
                    secretRef: 'plugin-broker-secret'
                  }
                  {
                    name: 'PLUGIN_TOKEN_ENC_KEY'
                    secretRef: 'plugin-token-enc-key'
                  }
                  {
                    name: 'GOOGLE_OAUTH_CLIENT_ID'
                    secretRef: 'google-oauth-client-id'
                  }
                  {
                    name: 'GOOGLE_OAUTH_CLIENT_SECRET'
                    secretRef: 'google-oauth-client-secret'
                  }
                  {
                    name: 'MS_OAUTH_CLIENT_ID'
                    secretRef: 'ms-oauth-client-id'
                  }
                  {
                    name: 'MS_OAUTH_CLIENT_SECRET'
                    secretRef: 'ms-oauth-client-secret'
                  }
                  {
                    name: 'PLUGIN_OAUTH_CALLBACK_BASE'
                    value: 'https://apim-${prefix}-prod.azure-api.net/api/v1/plugins'
                  }
                  {
                    name: 'COOKIE_SECURE'
                    value: 'true'
                  }
                ]
              : [],
            !empty(tenantRouterUrl)
              ? [
                  {
                    name: 'TENANT_ROUTER_URL'
                    value: tenantRouterUrl
                  }
                ]
              : []
          )
          probes: [
            {
              type: 'Startup'
              httpGet: {
                path: '/healthz'
                port: 8080
                scheme: 'HTTP'
              }
              periodSeconds: 10
              failureThreshold: 30
            }
            {
              type: 'Liveness'
              httpGet: {
                path: '/healthz'
                port: 8080
                scheme: 'HTTP'
              }
              periodSeconds: 30
            }
            {
              type: 'Readiness'
              httpGet: {
                path: '/healthz'
                port: 8080
                scheme: 'HTTP'
              }
              periodSeconds: 10
            }
          ]
        }
      ]
      scale: {
        minReplicas: 1
        maxReplicas: 3
        rules: [
          {
            name: 'http-scale'
            http: {
              metadata: {
                concurrentRequests: '50'
              }
            }
          }
        ]
      }
    }
  }
}

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = {
  name: acrName
}

resource acrPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(acr.id, apiIdentity.id, 'AcrPull')
  scope: acr
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '7f951dda-4ed3-4680-a7ca-43fe172d538d')
    principalId: apiIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

output managedIdentityPrincipalId string = apiApp.identity.principalId
output ingressFqdn string = apiApp.properties.configuration.ingress.fqdn
output internalFqdn string = 'http://${apiApp.properties.configuration.ingress.fqdn}'
output caeDefaultDomain string = cae.properties.defaultDomain
output caeStaticIp string = cae.properties.staticIp
output containerAppName string = apiApp.name
output caeName string = cae.name