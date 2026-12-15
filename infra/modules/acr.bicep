param location string
param prefix string
param tags object

@allowed([
  'Basic'
  'Standard'
  'Premium'
])
@description('Try Basic first; CI falls back if subscription policy blocks downgrade from Premium.')
param sku string = 'Basic'

var acrName = replace('cr${prefix}prod', '-', '')

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: acrName
  location: location
  tags: tags
  sku: {
    name: sku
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