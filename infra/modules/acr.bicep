param location string
param prefix string
param tags object
param peSubnetId string = ''
param acrDnsZoneId string = ''
param acrDataDnsZoneId string = ''

var acrName = replace('cr${prefix}prod', '-', '')

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: acrName
  location: location
  tags: tags
  sku: {
    name: 'Premium'
  }
  properties: {
    adminUserEnabled: false
    publicNetworkAccess: empty(peSubnetId) ? 'Enabled' : 'Disabled'
    networkRuleBypassOptions: 'AzureServices'
    policies: {
      quarantinePolicy: { status: 'disabled' }
      retentionPolicy: { days: 7, status: 'enabled' }
    }
  }
}

resource peRegistry 'Microsoft.Network/privateEndpoints@2024-01-01' = if (!empty(peSubnetId)) {
  name: 'pe-${acr.name}-registry'
  location: location
  tags: tags
  properties: {
    subnet: {
      id: peSubnetId
    }
    privateLinkServiceConnections: [
      {
        name: 'registry'
        properties: {
          privateLinkServiceId: acr.id
          groupIds: [
            'registry'
          ]
        }
      }
    ]
  }
}

resource peRegistryDns 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2024-01-01' = if (!empty(peSubnetId)) {
  parent: peRegistry
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'acr'
        properties: {
          privateDnsZoneId: acrDnsZoneId
        }
      }
    ]
  }
}

resource peData 'Microsoft.Network/privateEndpoints@2024-01-01' = if (!empty(peSubnetId)) {
  name: 'pe-${acr.name}-data'
  location: location
  tags: tags
  properties: {
    subnet: {
      id: peSubnetId
    }
    privateLinkServiceConnections: [
      {
        name: 'registry_data'
        properties: {
          privateLinkServiceId: acr.id
          groupIds: [
            'registry_data'
          ]
        }
      }
    ]
  }
}

resource peDataDns 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2024-01-01' = if (!empty(peSubnetId)) {
  parent: peData
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'acr-data'
        properties: {
          privateDnsZoneId: acrDataDnsZoneId
        }
      }
    ]
  }
}

output acrId string = acr.id
output loginServer string = acr.properties.loginServer
output acrName string = acr.name