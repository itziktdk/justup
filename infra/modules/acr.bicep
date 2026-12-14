param location string
param prefix string
param tags object

var acrName = replace('cr${prefix}prod', '-', '')

// Basic SKU does not support publicNetworkAccess Disabled / private link-only.
// Pull uses managed identity over the public endpoint; policy focus is on Key Vault / OpenAI PE.
resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: acrName
  location: location
  tags: tags
  sku: {
    name: 'Standard'
  }
  properties: {
    adminUserEnabled: false
    publicNetworkAccess: 'Enabled'
    networkRuleBypassOptions: 'AzureServices'
    policies: {
      quarantinePolicy: { status: 'disabled' }
      retentionPolicy: { days: 7, status: 'enabled' }
    }
  }
}

output acrId string = acr.id
output loginServer string = acr.properties.loginServer
output acrName string = acr.name