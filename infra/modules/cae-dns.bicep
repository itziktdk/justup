// Private DNS for internal Container Apps Environment (required for APIM in the same VNet).
param vnetName string
param tags object
param defaultDomain string
param staticIp string
@description('Relative DNS name for the API app (e.g. ca-justup-api.internal)')
param apiIngressRecordName string = 'ca-justup-api.internal'

resource vnet 'Microsoft.Network/virtualNetworks@2024-01-01' existing = {
  name: vnetName
}

resource caeZone 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: defaultDomain
  location: 'global'
  tags: tags
}

resource caeLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: caeZone
  name: 'link-${vnetName}'
  location: 'global'
  properties: {
    virtualNetwork: {
      id: vnet.id
    }
    registrationEnabled: false
  }
}

resource wildcardA 'Microsoft.Network/privateDnsZones/A@2020-06-01' = {
  parent: caeZone
  name: '*'
  properties: {
    ttl: 300
    aRecords: [
      {
        ipv4Address: staticIp
      }
    ]
  }
  dependsOn: [
    caeLink
  ]
}

// Internal ingress FQDNs: <app>.internal.<defaultDomain>
resource internalWildcardA 'Microsoft.Network/privateDnsZones/A@2020-06-01' = {
  parent: caeZone
  name: '*.internal'
  properties: {
    ttl: 300
    aRecords: [
      {
        ipv4Address: staticIp
      }
    ]
  }
  dependsOn: [
    caeLink
  ]
}

resource apiIngressA 'Microsoft.Network/privateDnsZones/A@2020-06-01' = {
  parent: caeZone
  name: apiIngressRecordName
  properties: {
    ttl: 300
    aRecords: [
      {
        ipv4Address: staticIp
      }
    ]
  }
  dependsOn: [
    caeLink
  ]
}

resource apexA 'Microsoft.Network/privateDnsZones/A@2020-06-01' = {
  parent: caeZone
  name: '@'
  properties: {
    ttl: 300
    aRecords: [
      {
        ipv4Address: staticIp
      }
    ]
  }
  dependsOn: [
    caeLink
  ]
}