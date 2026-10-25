import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearRecovery, hasRecovery, passwordProblem, recoveryFingerprint, rememberRecovery } from '../src/recovery-utils'
const data = new Map<string, string>()
vi.stubGlobal('sessionStorage', {getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key)})
afterEach(() => {data.clear(); vi.useRealTimers()})
describe('Console password recovery', () => {
  it('rejects short and mismatched passwords', () => {
    expect(passwordProblem('short', 'short')).toBe('Use at least 12 characters.')
    expect(passwordProblem('Long password 123', 'Different password')).toBe('The passwords do not match.')
    expect(passwordProblem('Long password 123', 'Long password 123')).toBe('')
  })
  it('binds reload recovery state to the current session without saving its token', async () => {
    await rememberRecovery('fixture-token')
    expect(await hasRecovery('fixture-token')).toBe(true)
    expect(await hasRecovery('different-token')).toBe(false)
    expect([...data.values()].join('')).not.toContain('fixture-token')
    expect(await recoveryFingerprint('fixture-token')).toHaveLength(64)
    clearRecovery(); expect(await hasRecovery('fixture-token')).toBe(false)
  })
  it('expires the recovery form and fails closed on corrupt browser state', async () => {
    vi.useFakeTimers(); await rememberRecovery('fixture-token'); vi.advanceTimersByTime(15 * 60 * 1000 + 1)
    expect(await hasRecovery('fixture-token')).toBe(false)
    data.set('vimbre-console-recovery', 'invalid json')
    expect(await hasRecovery('fixture-token')).toBe(false)
  })
})

