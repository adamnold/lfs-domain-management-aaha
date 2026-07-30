import type { DomainSyncResult } from '../types.ts'

export type NoticeTone = 'neutral' | 'success' | 'error'

export function connectionNoticeTone(ok: boolean, message: string): NoticeTone {
  if (ok) {
    return 'success'
  }
  return message.includes('desktop shell') ? 'neutral' : 'error'
}

export function syncNoticeTone(syncResult: DomainSyncResult): NoticeTone {
  const successful = syncResult.results.filter((result) => result.ok).length
  const failed = syncResult.results.length - successful

  if (failed === 0) {
    return 'success'
  }
  return successful > 0 ? 'neutral' : 'error'
}

export function autoRenewLabel(value: boolean | undefined): string {
  if (value === undefined) {
    return 'Unknown'
  }
  return value ? 'On' : 'Off'
}

export function isExpiredOrExpiringSoon(
  expiresAtValue: string | undefined,
  warningDays: number,
  now = Date.now(),
): boolean {
  if (!expiresAtValue) {
    return false
  }

  const expiresAt = new Date(expiresAtValue).getTime()
  if (!Number.isFinite(expiresAt)) {
    return false
  }

  const warningWindow = Math.max(0, warningDays) * 24 * 60 * 60 * 1000
  return expiresAt <= now + warningWindow
}

export function formatDateSafe(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return 'Unknown'
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}
