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
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'a97b65f2-0c6c-424f-b374-c5269b15996a')
    principalId: apimPrincipalId
    principalType: 'ServicePrincipal'
  }
}

resource apiOpenAiRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(apiPrincipalId)) {
  name: guid(aoai.id, apiPrincipalId, 'csu-api')
  scope: aoai
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'a97b65f2-0c6c-424f-b374-c5269b15996a')
    principalId: apiPrincipalId
    principalType: 'ServicePrincipal'
  }
}