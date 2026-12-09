import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()

function isValidSupabaseConfig(url: string, anonKey: string): boolean {
  if (!url || !anonKey) return false
  if (url.includes('your-project-id') || anonKey.includes('your-supabase-anon-public-key')) {
    return false
  }
  return /^https?:\/\/.+/.test(url)
}

export const isCloudSyncConfigured = isValidSupabaseConfig(rawUrl, rawAnonKey)

export const supabase: SupabaseClient | null = isCloudSyncConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null
