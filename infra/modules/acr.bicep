param location string
param prefix string
param tags object

var acrName = replace('cr${prefix}prod', '-', '')

// Premium SKU (subscription policy). Public endpoint + AzureServices bypass for `az acr build` in CI.
// Container Apps pull via user-assigned MI (AcrPull) over the public registry endpoint.
resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: acrName
  location: location
  tags: tags
  sku: {
    name: 'Premium'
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