param location string
param prefix string
param tags object
param apimSubnetId string
param logAnalyticsId string
param appInsightsId string
param backendForwardUrl string
@description('Ingress FQDN sent as Host header (internal Container Apps routing)')
param backendHost string
param openAiEndpoint string
param openAiDeployment string
param publisherEmail string
@description('Static Web App origin for browser CORS on the public web product')
param swaOrigin string

var apimName = 'apim-${prefix}-prod'
var openAiHost = replace(replace(openAiEndpoint, 'https://', ''), '/', '')
var apiPolicyDoc = replace(
  loadTextContent('../apim/policies/api-policy.xml'),
  '__BACKEND_HOST__',
  backendHost
)
var webProductPolicyDoc = replace(
  loadTextContent('../apim/policies/web-product-policy.xml'),
  '__SWA_ORIGIN__',
  swaOrigin
)

resource apim 'Microsoft.ApiManagement/service@2024-06-01-preview' = {
  name: apimName
  location: location
  tags: tags
  sku: {
    name: 'Developer'
    capacity: 1
  }
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    publisherName: 'JustUp.ai'
    publisherEmail: publisherEmail
    virtualNetworkType: 'External'
    virtualNetworkConfiguration: {
      subnetResourceId: apimSubnetId
    }
    publicNetworkAccess: 'Enabled'
    apiVersionConstraint: {
      minApiVersion: '2021-08-01'
    }
  }
}

resource logger 'Microsoft.ApiManagement/service/loggers@2024-06-01-preview' = {
  parent: apim
  name: 'appinsights-logger'
  properties: {
    loggerType: 'applicationInsights'
    credentials: {
      instrumentationKey: reference(appInsightsId, '2020-02-02').InstrumentationKey
    }
  }
}

resource backendApi 'Microsoft.ApiManagement/service/backends@2024-06-01-preview' = {
  parent: apim
  name: 'justup-api-backend'
  properties: {
    title: 'JustUp API Container App'
    protocol: 'http'
    url: backendForwardUrl
    description: 'Internal Container Apps ingress'
  }
}

resource backendOpenAi 'Microsoft.ApiManagement/service/backends@2024-06-01-preview' = {
  parent: apim
  name: 'openai-backend'
  properties: {
    title: 'Azure OpenAI'
    protocol: 'http'
    url: '${openAiEndpoint}/openai'
    resourceId: 'https://management.azure.com${openAiEndpoint}'
    credentials: {
      authorization: {
        scheme: 'ManagedIdentity'
        parameter: 'resource=https://cognitiveservices.azure.com'
      }
    }
  }
}

resource apiJustup 'Microsoft.ApiManagement/service/apis@2024-06-01-preview' = {
  parent: apim
  name: 'justup-api'
  properties: {
    displayName: 'JustUp API'
    path: 'api'
    protocols: [
      'https'
    ]
    subscriptionRequired: false
    serviceUrl: 'http://${backendHost}'
    format: 'openapi+json'
    value: loadTextContent('../../openapi/justup-api.json')
  }
}

resource apiOpenAi 'Microsoft.ApiManagement/service/apis@2024-06-01-preview' = {
  parent: apim
  name: 'justup-openai'
  properties: {
    displayName: 'JustUp AI Gateway (Azure OpenAI)'
    path: 'openai'
    protocols: [
      'https'
    ]
    subscriptionRequired: true
    serviceUrl: '${openAiEndpoint}/openai'
    format: 'openapi+json'
    value: loadTextContent('../../openapi/openai-proxy.json')
  }
}

resource apiPolicyJustup 'Microsoft.ApiManagement/service/apis/policies@2024-06-01-preview' = {
  parent: apiJustup
  name: 'policy'
  properties: {
    value: apiPolicyDoc
  }
}

resource apiPolicyOpenAi 'Microsoft.ApiManagement/service/apis/policies@2024-06-01-preview' = {
  parent: apiOpenAi
  name: 'policy'
  properties: {
    value: replace(
      replace(loadTextContent('../apim/policies/openai-policy.xml'), '__OPENAI_DEPLOYMENT__', openAiDeployment),
      '__OPENAI_HOST__',
      openAiHost
    )
  }
}

resource product 'Microsoft.ApiManagement/service/products@2024-06-01-preview' = {
  parent: apim
  name: 'justup-product'
  properties: {
    displayName: 'JustUp Production'
    description: 'Server/CI access with subscription key (OpenAI + API)'
    subscriptionRequired: true
    approvalRequired: false
    state: 'published'
  }
}

resource productWeb 'Microsoft.ApiManagement/service/products@2024-06-01-preview' = {
  parent: apim
  name: 'justup-web'
  properties: {
    displayName: 'JustUp Web UI'
    description: 'Browser access for SWA (CORS + rate limits, no subscription key)'
    subscriptionRequired: false
    state: 'published'
  }
}

resource productPolicyProd 'Microsoft.ApiManagement/service/products/policies@2024-06-01-preview' = {
  parent: product
  name: 'policy'
  properties: {
    value: loadTextContent('../apim/policies/prod-product-policy.xml')
  }
}

resource productPolicyWeb 'Microsoft.ApiManagement/service/products/policies@2024-06-01-preview' = {
  parent: productWeb
  name: 'policy'
  properties: {
    value: webProductPolicyDoc
  }
}

resource productApiJustup 'Microsoft.ApiManagement/service/products/apis@2024-06-01-preview' = {
  parent: product
  name: apiJustup.name
}

resource productApiOpenAi 'Microsoft.ApiManagement/service/products/apis@2024-06-01-preview' = {
  parent: product
  name: apiOpenAi.name
}

resource productWebApiJustup 'Microsoft.ApiManagement/service/products/apis@2024-06-01-preview' = {
  parent: productWeb
  name: apiJustup.name
}

resource subscription 'Microsoft.ApiManagement/service/subscriptions@2024-06-01-preview' = {
  parent: apim
  name: 'justup-prod-sub'
  properties: {
    displayName: 'JustUp Production Subscription'
    scope: product.id
    state: 'active'
    allowTracing: false
  }
}

output gatewayUrl string = apim.properties.gatewayUrl
output apimResourceId string = apim.id
output apimName string = apim.name
output apimPrincipalId string = apim.identity.principalId
output subscriptionName string = subscription.name
output webProductName string = productWeb.name