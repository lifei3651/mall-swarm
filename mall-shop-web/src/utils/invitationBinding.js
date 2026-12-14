const KEY = 'shop_pending_invitation_v3'
const MAX_AGE = 24 * 60 * 60 * 1000
const valid = code => typeof code === 'string' && /^[A-Z0-9]{8}$/.test(code)

export function invitationState(storage = sessionStorage, now = Date.now()) {
  try {
    const value = JSON.parse(storage.getItem(KEY) || 'null')
    if (valid(value?.code) && Number.isFinite(value.expiresAt) && value.expiresAt > now
      && value.expiresAt <= now + MAX_AGE && (value.candidate == null || valid(value.candidate))) return value
    storage.removeItem(KEY)
  } catch (_) { /* Unreadable cache cannot authorize binding. */ }
  return null
}

export function pendingInvitation(storage = sessionStorage, now = Date.now()) {
  const state = invitationState(storage, now)
  return state && !state.candidate ? state.code : ''
}

export function captureInvitation(query, storage = sessionStorage, now = Date.now(), authenticated = false) {
  const raw = query?.inviteCode || query?.code
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  if (valid(code)) {
    const current = invitationState(storage, now)
    if (authenticated || !current) {
      storage.setItem(KEY, JSON.stringify({ code, expiresAt: now + MAX_AGE }))
    } else if (current.code !== code) {
      // A second guest link never renews the original 24-hour window.
      storage.setItem(KEY, JSON.stringify({ ...current, candidate: code }))
    }
  }
  return pendingInvitation(storage, now)
}

export function chooseInvitation(expected, choice, storage = sessionStorage, now = Date.now()) {
  const state = invitationState(storage, now)
  if (!state?.candidate || state.code !== expected?.code || state.candidate !== expected.candidate
    || state.expiresAt !== expected.expiresAt) return false
  if (choice === 'skip') clearInvitation(storage)
  else if (choice === 'keep' || choice === 'new') {
    storage.setItem(KEY, JSON.stringify({ code: choice === 'new' ? state.candidate : state.code, expiresAt: state.expiresAt }))
  } else return false
  return true
}

// The protected page can be nested in login's redirect. Never replay a rejected share on return.
export function withoutInvitation(path) {
  const url = new URL(path, 'https://shop.invalid')
  url.searchParams.delete('inviteCode')
  if (valid(url.searchParams.get('code')?.trim().toUpperCase())) url.searchParams.delete('code')
  return url.pathname + url.search + url.hash
}

export function clearInvitation(storage = sessionStorage) { storage.removeItem(KEY) }
let inFlight
export async function bindPendingInvitation({ hasSession, restoreSession, bind, owner, storage = sessionStorage }) {
  const code = pendingInvitation(storage)
  if (!code || inFlight) return inFlight
  inFlight = (async () => {
    if (!hasSession() && !await restoreSession()) return
    if (pendingInvitation(storage) !== code) return
    const expectedOwner = owner()
    try {
      const result = await bind(code)
      if (!hasSession() || owner() !== expectedOwner) return
      if (pendingInvitation(storage) === code) clearInvitation(storage)
      return result
    } catch (_) { /* Retain the share for an explicit retry without blocking login. */ }
  })().finally(() => { inFlight = null })
  return inFlight
}
