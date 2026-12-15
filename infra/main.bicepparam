using 'main.bicep'

param location = 'westeurope'
param aoaiLocation = 'swedencentral'
param deployContainerApp = true
param deployApim = true
param deployPostgres = true
param deployAks = true
param budgetMonthlyAmount = 450
param tenantPoolVmSize = 'Standard_D8as_v6'