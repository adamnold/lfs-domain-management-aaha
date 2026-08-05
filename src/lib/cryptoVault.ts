import type { EncryptedVault, ProfileVaultData } from '../types'

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const ITERATIONS = 250_000

export function createEmptyVaultData(): ProfileVaultData {
  return {
    version: 2,
    connections: [],
    domains: [],
    audit: [],
    settings: {
      expiryWarningDays: 30,
      enableLocalAlerts: true,
      syncOnUnlock: false,
      autoLockMinutes: 15,
      rememberUnlock: false,
    },
  }
}

export async function encryptVault(
  passphrase: string,
  data: ProfileVaultData,
  existingSalt?: string,
): Promise<EncryptedVault> {
  const salt = existingSalt ? base64ToBytes(existingSalt) : crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(passphrase, salt)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    encoder.encode(JSON.stringify(data)),
  )

  return {
    version: 1,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA-256',
    iterations: ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  }
}

export async function decryptVault(
  passphrase: string,
  vault: EncryptedVault,
): Promise<ProfileVaultData> {
  const salt = base64ToBytes(vault.salt)
  const iv = base64ToBytes(vault.iv)
  const key = await deriveKey(passphrase, salt)

  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(base64ToBytes(vault.ciphertext)),
    )
    return JSON.parse(decoder.decode(plaintext)) as ProfileVaultData
  } catch {
    throw new Error('Unable to unlock this profile. Check the passphrase.')
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}
