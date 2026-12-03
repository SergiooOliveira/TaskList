const OFFLINE = "You're offline — check your connection."

const messageOf = (e: unknown) =>
  e instanceof Error ? e.message : e && typeof e === 'object' && 'message' in e ? String(e.message) : ''

// Chrome says "Failed to fetch", Firefox "NetworkError…", Safari "Load failed"; Supabase passes them on as messages.
export const isOffline = (e: unknown) =>
  (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed/i.test(messageOf(e))

// The line to show for a failure: plain words for a lost connection, else the error's own message.
export const errorText = (e: unknown) => (isOffline(e) ? OFFLINE : messageOf(e) || 'Something went wrong.')

// The toast for a failed action, e.g. "Couldn't save — check your connection".
export const failText = (verb: string, e: unknown) => `Couldn't ${verb}${isOffline(e) ? ' — check your connection' : ''}`
