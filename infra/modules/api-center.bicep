param location string
param prefix string
param tags object
param apimGatewayUrl string

var serviceName = 'apic-${prefix}-prod'

resource apiCenter 'Microsoft.ApiCenter/services@2024-03-01' = {
  name: serviceName
  location: location
  tags: tags
  sku: {
    name: 'Free'
  }
}

resource workspace 'Microsoft.ApiCenter/services/workspaces@2024-03-01' = {
  parent: apiCenter
  name: 'default'
  properties: {
    title: 'JustUp Default Workspace'
    description: 'Production APIs; gateway ${apimGatewayUrl}'
  }
}

output apiCenterName string = apiCenter.name
output workspaceName string = workspace.name