param resourceGroupName string
param alertEmail string
param startDate string
param monthlyAmount int = 450

resource budget 'Microsoft.Consumption/budgets@2024-08-01' = {
  name: 'budget-justup-prod'
  scope: resourceGroup()
  properties: {
    category: 'Cost'
    amount: monthlyAmount
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: startDate
      endDate: '2090-12-31T00:00:00Z'
    }
    filter: {
      dimensions: {
        name: 'ResourceGroupName'
        operator: 'In'
        values: [
          resourceGroupName
        ]
      }
    }
    notifications: {
      actual_GreaterThan_80_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 80
        contactEmails: [
          alertEmail
        ]
        contactRoles: [
          'Owner'
        ]
        thresholdType: 'Actual'
      }
      actual_GreaterThan_100_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 100
        contactEmails: [
          alertEmail
        ]
        contactRoles: [
          'Owner'
        ]
        thresholdType: 'Actual'
      }
      forecast_GreaterThan_90_Percent: {
        enabled: true
        operator: 'GreaterThan'
        threshold: 90
        contactEmails: [
          alertEmail
        ]
        contactRoles: [
          'Owner'
        ]
        thresholdType: 'Forecasted'
      }
    }
  }
}