const REQUEST_TIMEOUT_MS = 30_000

async function fetchWithTimeout(
  url,
  options = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  fetchImplementation = fetch,
) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetchImplementation(url, {
      ...options,
      signal: controller.signal,
    })
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw new Error(`Registrar request timed out after ${Math.ceil(timeoutMs / 1000)} seconds.`)
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

module.exports = {
  REQUEST_TIMEOUT_MS,
  fetchWithTimeout,
}
