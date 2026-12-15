param location string
param prefix string
param tags object

var swaName = 'swa-${prefix}-prod'

resource swa 'Microsoft.Web/staticSites@2023-12-01' = {
  name: swaName
  location: location
  tags: tags
  sku: {
    name: 'Standard'
    tier: 'Standard'
  }
  properties: {
    stagingEnvironmentPolicy: 'Enabled'
    allowConfigFileUpdates: true
  }
}

output defaultHostname string = swa.properties.defaultHostname
output staticWebAppName string = swa.name