targetScope = 'resourceGroup'

@description('Primary Azure region for compute and networking')
param location string = 'westeurope'

@description('Azure OpenAI region (swedencentral if gpt-4.1-mini unavailable in westeurope)')
param aoaiLocation string = 'swedencentral'

param prefix string = 'justup'

param tags object = {
  project: 'justup'
  env: 'prod'
}

param aoaiDeploymentName string = 'gpt-4.1-mini'
param aoaiModelName string = 'gpt-4.1-mini'
param aoaiModelVersion string = '2025-04-14'

param alertEmail string = 'itzik@justup.ai'

@description('Set false for first deploy before API image exists in ACR')
param deployContainerApp bool = true

@description('Deploy APIM (long-running); set false only for split bootstrap')
param deployApim bool = true

@description('Deploy API Center service (requires Microsoft.ApiCenter RP registration)')
param deployApiCenter bool = true

param publisherEmail string = 'admin@justup.ai'

param imageTag string = 'latest'

param budgetStartDate string = '2025-12-01T00:00:00Z'

param budgetMonthlyAmount int = 450

@description('PostgreSQL Flexible Server (private VNet) for product data')
param deployPostgres bool = true

@secure()
param postgresAdminPassword string = uniqueString(resourceGroup().id, prefix, 'pg-v1')

@description('AKS with Kata tenant pool (G1-proven KataVmIsolation on Azure Linux)')
param deployAks bool = true

@description('Tenant node pool VM SKU; CI may override on capacity errors')
param tenantPoolVmSize string = 'Standard_D8as_v6'
param systemPoolVmSize string = 'Standard_D2as_v6'

@description('Internal tenant-router ILB URL (set after aks-platform-deploy.sh)')
param tenantRouterUrl string = ''

@allowed([
  'Basic'
  'Standard'
  'Premium'
])
@description('Only lowered to Basic in bootstrap when policy allows; default Premium for existing registries with PE.')
param acrSku string = 'Premium'

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: {
    location: location
    prefix: prefix
    tags: tags
  }
}

module network 'modules/network.bicep' = {
  name: 'network'
  params: {
    location: location
    prefix: prefix
    tags: tags
  }
}

module privateDns 'modules/private-dns.bicep' = {
  name: 'private-dns'
  params: {
    location: location
    vnetName: network.outputs.vnetName
    tags: tags
  }
}

module acr 'modules/acr.bicep' = {
  name: 'acr'
  params: {
    location: location
    prefix: prefix
    tags: tags
    sku: acrSku
  }
}

module keyVault 'modules/keyvault.bicep' = {
  name: 'keyvault'
  params: {
    location: location
    prefix: prefix
    tags: tags
    privateDnsZoneId: privateDns.outputs.keyVaultDnsZoneId
    peSubnetId: network.outputs.peSubnetId
  }
}

module appSecrets 'modules/app-secrets.bicep' = if (deployPostgres) {
  name: 'app-secrets'
  params: {
    keyVaultName: keyVault.outputs.keyVaultName
    sessionSecret: uniqueString(resourceGroup().id, prefix, 'session-v1', subscription().subscriptionId)
  }
}

module postgres 'modules/postgres.bicep' = if (deployPostgres) {
  name: 'postgres'
  params: {
    location: location
    prefix: prefix
    tags: tags
    postgresSubnetId: network.outputs.postgresSubnetId
    postgresDnsZoneId: privateDns.outputs.postgresDnsZoneId
    keyVaultName: keyVault.outputs.keyVaultName
    adminPassword: postgresAdminPassword
  }
}

module openAiPeNetwork 'modules/network-aoai.bicep' = if (aoaiLocation != location) {
  name: 'network-aoai'
  params: {
    aoaiLocation: aoaiLocation
    prefix: prefix
    tags: tags
    hubVnetId: network.outputs.vnetId
    hubVnetName: network.outputs.vnetName
  }
}

module openAi 'modules/openai.bicep' = {
  name: 'openai'
  params: {
    aoaiLocation: aoaiLocation
    prefix: prefix
    tags: tags
    deploymentName: aoaiDeploymentName
    modelName: aoaiModelName
    modelVersion: aoaiModelVersion
    peSubnetId: aoaiLocation == location ? network.outputs.peSubnetId : openAiPeNetwork!.outputs.peSubnetId
    privateDnsZoneId: privateDns.outputs.openAiDnsZoneId
    vnetId: aoaiLocation == location ? network.outputs.vnetId : openAiPeNetwork!.outputs.vnetId
  }
}

module containerApps 'modules/container-apps.bicep' = if (deployContainerApp) {
  name: 'container-apps'
  params: {
    location: location
    prefix: prefix
    tags: tags
    caeSubnetId: network.outputs.caeSubnetId
    logAnalyticsId: monitoring.outputs.logAnalyticsId
    appInsightsConnectionString: monitoring.outputs.appInsightsConnectionString
    acrLoginServer: acr.outputs.loginServer
    acrName: acr.outputs.acrName
    openAiEndpoint: openAi.outputs.endpoint
    openAiDeployment: aoaiDeploymentName
    imageName: 'justup-api'
    imageTag: imageTag
    keyVaultName: keyVault.outputs.keyVaultName
    postgresHost: deployPostgres ? postgres!.outputs.fqdn : ''
    postgresDatabase: deployPostgres ? postgres!.outputs.databaseName : 'justup'
    enableDatabase: deployPostgres
    tenantRouterUrl: tenantRouterUrl
  }
  dependsOn: deployPostgres ? [
    postgres
    appSecrets
  ] : []
}

module aks 'modules/aks.bicep' = if (deployAks) {
  name: 'aks'
  params: {
    location: location
    prefix: prefix
    tags: tags
    aksSubnetId: network.outputs.aksSubnetId
    logAnalyticsId: monitoring.outputs.logAnalyticsId
    acrName: acr.outputs.acrName
    tenantPoolVmSize: tenantPoolVmSize
    systemPoolVmSize: systemPoolVmSize
  }
}

resource existingApiApp 'Microsoft.App/containerApps@2024-03-01' existing = if (!deployContainerApp && deployApim) {
  name: 'ca-${prefix}-api'
}

resource existingCae 'Microsoft.App/managedEnvironments@2024-03-01' existing = if (!deployContainerApp && deployApim) {
  name: 'cae-${prefix}-prod'
}

var caeDefaultDomain = deployContainerApp
  ? containerApps!.outputs.caeDefaultDomain
  : existingCae!.properties.defaultDomain

var caeStaticIp = deployContainerApp
  ? containerApps!.outputs.caeStaticIp
  : existingCae!.properties.staticIp

module caeDns 'modules/cae-dns.bicep' = if (deployContainerApp || deployApim) {
  name: 'cae-dns'
  params: {
    vnetName: network.outputs.vnetName
    tags: tags
    defaultDomain: caeDefaultDomain
    staticIp: caeStaticIp
  }
}

var apiBackendHost = deployContainerApp
  ? containerApps!.outputs.ingressFqdn
  : (deployApim ? existingApiApp!.properties.configuration.ingress.fqdn : 'localhost')

@description('APIM backend uses private DNS FQDN (resolves to CAE static IP in VNet); Host matches ingress.')
var apiBackendForwardUrl = 'http://${apiBackendHost}'

module staticWeb 'modules/static-web.bicep' = {
  name: 'static-web'
  params: {
    location: location
    prefix: prefix
    tags: tags
  }
}

module apim 'modules/apim.bicep' = if (deployApim) {
  name: 'apim'
  params: {
    location: location
    prefix: prefix
    tags: tags
    apimSubnetId: network.outputs.apimSubnetId
    logAnalyticsId: monitoring.outputs.logAnalyticsId
    appInsightsId: monitoring.outputs.appInsightsId
    backendForwardUrl: apiBackendForwardUrl
    backendHost: apiBackendHost
    openAiEndpoint: openAi.outputs.endpoint
    openAiDeployment: aoaiDeploymentName
    publisherEmail: publisherEmail
    swaOrigin: 'https://${staticWeb.outputs.defaultHostname}'
  }
  dependsOn: deployContainerApp ? [
    containerApps
    openAi
    caeDns
    staticWeb
  ] : [
    openAi
    caeDns
    staticWeb
  ]
}

resource swaForLink 'Microsoft.Web/staticSites@2023-12-01' existing = if (deployApim) {
  name: staticWeb.outputs.staticWebAppName
}

resource swaApimLinkedBackend 'Microsoft.Web/staticSites/linkedBackends@2023-12-01' = if (deployApim) {
  parent: swaForLink
  name: 'apim'
  properties: {
    backendResourceId: apim!.outputs.apimResourceId
    region: location
  }
  dependsOn: [
    apim
  ]
}

module apiCenter 'modules/api-center.bicep' = if (deployApim && deployApiCenter) {
  name: 'api-center'
  params: {
    location: location
    prefix: prefix
    tags: tags
    apimGatewayUrl: apim!.outputs.gatewayUrl
  }
  dependsOn: [
    apim
  ]
}

param deployBudget bool = true

module budget 'modules/budget.bicep' = if (deployBudget) {
  name: 'budget'
  params: {
    resourceGroupName: resourceGroup().name
    alertEmail: alertEmail
    startDate: budgetStartDate
    monthlyAmount: budgetMonthlyAmount
  }
}

output apiBackendForwardUrl string = deployApim ? apiBackendForwardUrl : ''
output apiBackendHost string = deployApim ? apiBackendHost : ''
output apimGatewayUrl string = deployApim ? apim!.outputs.gatewayUrl : ''
output apiBasePath string = deployApim ? '${apim!.outputs.gatewayUrl}/api/v1' : ''
output containerAppFqdn string = deployContainerApp ? containerApps!.outputs.internalFqdn : apiBackendHost
output openAiEndpoint string = openAi.outputs.endpoint
output acrLoginServer string = acr.outputs.loginServer
output logAnalyticsWorkspaceId string = monitoring.outputs.logAnalyticsId
output apimName string = deployApim ? apim!.outputs.apimName : ''
output apiManagedIdentityPrincipalId string = deployContainerApp ? containerApps!.outputs.managedIdentityPrincipalId : ''
output staticWebHostname string = staticWeb.outputs.defaultHostname
#disable-next-line outputs-should-not-contain-secrets
output postgresAdminPassword string = deployPostgres ? postgresAdminPassword : ''