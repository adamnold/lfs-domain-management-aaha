import type { ProfileRecord, ProfileVaultData } from '../types'
import { createEmptyVaultData, decryptVault, encryptVault } from './cryptoVault'

const PROFILES_KEY = 'domain-desk:profiles:v1'

export type ProfileSession = {
  profile: ProfileRecord
  data: ProfileVaultData
  passphrase: string
}

export function loadProfiles(): ProfileRecord[] {
  const raw = localStorage.getItem(PROFILES_KEY)
  if (!raw) {
    return []
  }

  try {
    return JSON.parse(raw) as ProfileRecord[]
  } catch {
    return []
  }
}

export async function createProfile(name: string, passphrase: string): Promise<ProfileSession> {
  const now = new Date().toISOString()
  const data = createEmptyVaultData()
  const profile: ProfileRecord = {
    id: crypto.randomUUID(),
    name: name.trim(),
    createdAt: now,
    updatedAt: now,
    vault: await encryptVault(passphrase, data),
  }
  saveProfiles([...loadProfiles(), profile])
  return { profile, data, passphrase }
}

export async function unlockProfile(
  profileId: string,
  passphrase: string,
): Promise<ProfileSession> {
  const profile = loadProfiles().find((candidate) => candidate.id === profileId)
  if (!profile) {
    throw new Error('Profile not found.')
  }
  const data = await decryptVault(passphrase, profile.vault)
  return { profile, data, passphrase }
}

export async function saveProfileSession(session: ProfileSession): Promise<ProfileSession> {
  const now = new Date().toISOString()
  const updatedProfile: ProfileRecord = {
    ...session.profile,
    updatedAt: now,
    vault: await encryptVault(session.passphrase, session.data, session.profile.vault.salt),
  }
  const profiles = loadProfiles().map((profile) =>
    profile.id === updatedProfile.id ? updatedProfile : profile,
  )
  saveProfiles(profiles)
  return {
    ...session,
    profile: updatedProfile,
  }
}

export function deleteProfile(profileId: string): void {
  saveProfiles(loadProfiles().filter((profile) => profile.id !== profileId))
}

function saveProfiles(profiles: ProfileRecord[]): void {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles))
}
