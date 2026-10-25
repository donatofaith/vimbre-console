const recoveryKey = 'vimbre-console-recovery'
export function passwordProblem(password: string, confirmation: string) {
  if (password.length < 12) return 'Use at least 12 characters.'
  if (password !== confirmation) return 'The passwords do not match.'
  return ''
}
export async function recoveryFingerprint(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('')
}
export async function rememberRecovery(token: string) {
  sessionStorage.setItem(recoveryKey, JSON.stringify({fingerprint: await recoveryFingerprint(token), expires: Date.now() + 15 * 60 * 1000}))
}
export async function hasRecovery(token: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(recoveryKey) ?? 'null')
    return Boolean(value && typeof value.expires === 'number' && value.expires > Date.now() && value.fingerprint === await recoveryFingerprint(token))
  } catch { return false }
}
export function clearRecovery() { sessionStorage.removeItem(recoveryKey) }

