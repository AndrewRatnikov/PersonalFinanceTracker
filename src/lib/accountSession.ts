// Optional Supabase account (spec §2.6). The app works without one; account
// UI shows only with ENABLE_ACCOUNTS or when a session already exists. The
// session is read locally from the browser client, never through the server.

import { useQuery } from '@tanstack/react-query'

import { ENABLE_ACCOUNTS } from './featureFlags'
import { createBrowserSupabaseClient } from './supabase'

export interface AccountSession {
  userId: string
  email: string | null
  name: string | null // user_metadata.full_name, else .name
  avatarUrl: string | null // https only: user_metadata.avatar_url, else .picture
}

export const ACCOUNT_SESSION_QUERY_KEY = ['account-session'] as const

// A metadata value counts only when it is a string with visible content.
function metaString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

// Only an absolute https URL counts (user_metadata is user-editable). The
// value comes back as given, untrimmed; anything else, or a parse error, is null.
function metaHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  try {
    return new URL(value).protocol === 'https:' ? value : null
  } catch {
    return null
  }
}

export async function getAccountSession(): Promise<AccountSession | null> {
  if (typeof window === 'undefined') return null
  try {
    const { data } = await createBrowserSupabaseClient().auth.getSession()
    const user = data.session?.user
    if (!user) return null
    // Read from the stored session (no network), so it works offline.
    const meta = (user.user_metadata as Record<string, unknown> | undefined) ?? {}
    return {
      userId: user.id,
      email: user.email ?? null,
      name: metaString(meta.full_name) ?? metaString(meta.name),
      avatarUrl: metaHttpsUrl(meta.avatar_url) ?? metaHttpsUrl(meta.picture),
    }
  } catch {
    return null
  }
}

// Ends the Supabase session only. Local data on this device is untouched.
export async function signOutAccount(): Promise<void> {
  const { error } = await createBrowserSupabaseClient().auth.signOut()
  if (error) throw error
}

export function useAccountSession(): AccountSession | null {
  const { data } = useQuery({
    queryKey: ACCOUNT_SESSION_QUERY_KEY,
    queryFn: getAccountSession,
    staleTime: Infinity,
  })
  return data ?? null
}

// True once the session check has finished and found no session. False while
// it is still loading, so nothing flashes "signed out" at startup.
export function useAccountSignedOut(): boolean {
  const { data, isSuccess } = useQuery({
    queryKey: ACCOUNT_SESSION_QUERY_KEY,
    queryFn: getAccountSession,
    staleTime: Infinity,
  })
  return isSuccess && data === null
}

export function useAccountsVisible(): boolean {
  const session = useAccountSession()
  return ENABLE_ACCOUNTS || session !== null
}
