@description('AKS for OpenClaw tenant pods (Kata). Enable after Microsoft.ContainerService/KataVmIsolation preview is registered.')
param location string
param prefix string
param tags object
param aksSubnetId string
param logAnalyticsId string
param acrName string
param tenantPoolVmSize string = 'Standard_D8as_v6'
param systemPoolVmSize string = 'Standard_D2as_v6'

var clusterName = 'aks-${prefix}-prod-we'

// 2024-09-01 preflight expects KataMshvVmIsolation; runtimeClass kata-vm-isolation remains valid on nodes.
resource aks 'Microsoft.ContainerService/managedClusters@2024-09-01' = {
  name: clusterName
  location: location
  tags: tags
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    dnsPrefix: 'justup-prod'
    enableRBAC: true
    networkProfile: {
      networkPlugin: 'azure'
      networkPolicy: 'azure'
      outboundType: 'loadBalancer'
      serviceCidr: '10.1.0.0/16'
      dnsServiceIP: '10.1.0.10'
    }
    agentPoolProfiles: [
      {
        name: 'sys'
        mode: 'System'
        vmSize: systemPoolVmSize
        count: 1
        osType: 'Linux'
        osSKU: 'AzureLinux'
        vnetSubnetID: aksSubnetId
        enableAutoScaling: false
      }
      {
        name: 'tenantkata'
        mode: 'User'
        vmSize: tenantPoolVmSize
        count: 1
        minCount: 1
        maxCount: 2
        osType: 'Linux'
        osSKU: 'AzureLinux'
        vnetSubnetID: aksSubnetId
        enableAutoScaling: true
        workloadRuntime: 'KataMshvVmIsolation'
      }
    ]
    apiServerAccessProfile: {
      enablePrivateCluster: true
    }
    oidcIssuerProfile: {
      enabled: true
    }
    securityProfile: {
      workloadIdentity: {
        enabled: true
      }
    }
    addonProfiles: {
      omsagent: {
        enabled: true
        config: {
          logAnalyticsWorkspaceResourceID: logAnalyticsId
        }
      }
    }
  }
}

output clusterName string = aks.name
output acrName string = acrName
output oidcIssuerUrl string = aks.properties.oidcIssuerProfile.issuerURL