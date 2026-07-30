const assert = require('node:assert/strict')
const test = require('node:test')
const { fetchWithTimeout } = require('../electron/network.cjs')

test('fetchWithTimeout returns a completed response', async () => {
  const expected = { ok: true }
  const actual = await fetchWithTimeout(
    'https://example.test',
    {},
    100,
    async () => expected,
  )
  assert.equal(actual, expected)
})

test('fetchWithTimeout aborts a request that does not finish', async () => {
  const hangingFetch = (_url, options) =>
    new Promise((_resolve, reject) => {
      options.signal.addEventListener(
        'abort',
        () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        },
        { once: true },
      )
    })

  await assert.rejects(
    fetchWithTimeout('https://example.test', {}, 5, hangingFetch),
    /timed out after 1 seconds/,
  )
})
