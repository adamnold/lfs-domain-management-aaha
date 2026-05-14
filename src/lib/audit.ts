import type { AuditEvent } from '../types'

export function createAuditEvent(
  action: string,
  target: string,
  detail: string,
): AuditEvent {
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    action,
    target,
    detail,
  }
}
