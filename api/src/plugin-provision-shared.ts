export function tenantKeyFromAssistantId(assistantId: string): string {
  return assistantId.replace(/-/g, '').slice(0, 8)
}

export function tenantNamespace(assistantId: string): string {
  return `t-${assistantId.replace(/-/g, '').slice(0, 12)}`
}