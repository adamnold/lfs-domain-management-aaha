import assert from 'node:assert/strict'
import test from 'node:test'
import {
  autoRenewLabel,
  connectionNoticeTone,
  formatDateSafe,
  isExpiredOrExpiringSoon,
  syncNoticeTone,
} from '../src/lib/domainPresentation.ts'
import type { DomainSyncResult } from '../src/types.ts'

test('auto-renew keeps unknown distinct from off', () => {
  assert.equal(autoRenewLabel(true), 'On')
  assert.equal(autoRenewLabel(false), 'Off')
  assert.equal(autoRenewLabel(undefined), 'Unknown')
})

test('expiry warning includes expired and near-term domains', () => {
  const now = Date.parse('2026-07-30T12:00:00Z')
  assert.equal(isExpiredOrExpiringSoon('2026-07-29T12:00:00Z', 30, now), true)
  assert.equal(isExpiredOrExpiringSoon('2026-08-15T12:00:00Z', 30, now), true)
  assert.equal(isExpiredOrExpiringSoon('2026-10-15T12:00:00Z', 30, now), false)
  assert.equal(isExpiredOrExpiringSoon('not-a-date', 30, now), false)
})

test('connection and sync notices do not style failures as success', () => {
  assert.equal(connectionNoticeTone(true, 'Connected.'), 'success')
  assert.equal(connectionNoticeTone(false, 'Invalid credentials.'), 'error')
  assert.equal(connectionNoticeTone(false, 'Use the desktop shell.'), 'neutral')

  const result = (okValues: boolean[]): DomainSyncResult => ({
    checkedAt: '2026-07-30T12:00:00Z',
    domains: [],
    results: okValues.map((ok, index) => ({
      connectionId: String(index),
      registrar: 'cloudflare',
      label: `Connection ${index}`,
      ok,
      checkedAt: '2026-07-30T12:00:00Z',
      message: ok ? 'Synced.' : 'Failed.',
      domainCount: 0,
    })),
  })

  assert.equal(syncNoticeTone(result([true, true])), 'success')
  assert.equal(syncNoticeTone(result([true, false])), 'neutral')
  assert.equal(syncNoticeTone(result([false, false])), 'error')
})

test('invalid dates render as unknown instead of throwing', () => {
  assert.equal(formatDateSafe('not-a-date'), 'Unknown')
})
