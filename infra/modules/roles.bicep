param openAiAccountName string
param apiPrincipalId string = ''
param apimPrincipalId string = ''
resource aoai 'Microsoft.CognitiveServices/accounts@2024-10-01' existing = {
  name: openAiAccountName
}

resource apimOpenAiRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(apimPrincipalId)) {
  name: guid(aoai.id, apimPrincipalId, 'csu-apim')
  scope: aoai
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '5e0bd7bd-7b93-4f28-af87-19fc36ad61bd')
    principalId: apimPrincipalId
    principalType: 'ServicePrincipal'
  }
}

resource apiOpenAiRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(apiPrincipalId)) {
  name: guid(aoai.id, apiPrincipalId, 'csu-api')
  scope: aoai
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '5e0bd7bd-7b93-4f28-af87-19fc36ad61bd')
    principalId: apiPrincipalId
    principalType: 'ServicePrincipal'
  }
}