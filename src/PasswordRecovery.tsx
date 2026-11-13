import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './api'
import { ConsoleBrand } from './ConsoleBrand'
import { Verify } from './Verify'
import { clearRecovery, hasRecovery, passwordProblem, rememberRecovery } from './recovery-utils'
import { checkPasswordExposure } from './password-exposure'

export function PasswordRequest() {
  const [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState('')
  const [until, setUntil] = useState(0), [now, setNow] = useState(Date.now)
  const pending = useRef(false)
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => { if (!until) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [until])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current || Date.now() < until) return
    pending.current = true; setBusy(true); setError('')
    try {
      const {error} = await supabase.auth.resetPasswordForEmail(email.trim(), {redirectTo: new URL('/reset-password', window.location.origin).href})
      if (error) { if (error.status === 429) {setUntil(Date.now() + 60000); setNow(Date.now())} throw error }
      setSent(true); setUntil(Date.now() + 60000); setNow(Date.now())
    } catch { setError('We could not send the reset link. Wait a minute and try again.') }
    finally { pending.current = false; setBusy(false) }
  }
  return <div className="auth"><ConsoleBrand/><form onSubmit={event => void submit(event)}><h1>Reset your password</h1><p className="auth-note">Your Console and Vimbre account use the same password.</p><label>Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="name@vimbre.com"/></label>{sent && <p role="status">If that email has a Vimbre account, a reset link is on its way. Open it in this browser.</p>}{error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy || remaining > 0}>{busy ? 'Sending…' : remaining ? `Send again in ${remaining}s` : sent ? 'Send another link' : 'Send reset link'}</button><Link className="auth-link" to="/">Back to sign in</Link></form></div>
}

export function PasswordReset() {
  const [phase, setPhase] = useState<'checking' | 'invalid' | 'verify' | 'ready' | 'saved'>('checking')
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState(''), [visible, setVisible] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const started = useRef(false), pending = useRef(false)
  async function prepare(allowNewSession = false) {
    const {data, error} = await supabase.auth.getSession()
    if (error || !data.session) { setPhase('invalid'); return }
    if (!allowNewSession && !await hasRecovery(data.session.access_token)) { setPhase('invalid'); return }
    const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (assurance.error || !assurance.data) { setPhase('invalid'); return }
    if (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2') { setPhase('verify'); return }
    await rememberRecovery(data.session.access_token); setPhase('ready')
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      try {
        const url = new URL(window.location.href), code = url.searchParams.get('code'), flowId = url.searchParams.get('sb_flow_id')
        const rejected = url.searchParams.has('error') || new URLSearchParams(url.hash.slice(1)).has('error')
        window.history.replaceState(window.history.state, '', '/reset-password')
        if (rejected) { clearRecovery(); setPhase('invalid'); return }
        if (code) {
          clearRecovery()
          let recoveryEvent = false
          const listener = supabase.auth.onAuthStateChange(event => {if (event === 'PASSWORD_RECOVERY') recoveryEvent = true})
          const result = await supabase.auth.exchangeCodeForSession(code, flowId ? {flowId} : undefined).finally(() => listener.data.subscription.unsubscribe())
          if (result.error || !result.data.session || !recoveryEvent) { await supabase.auth.signOut({scope: 'local'}); setPhase('invalid'); return }
          await rememberRecovery(result.data.session.access_token)
        }
        await prepare()
      } catch { clearRecovery(); setPhase('invalid') }
    })()
  }, [])
  async function leave() { clearRecovery(); await supabase.auth.signOut({scope: 'local'}); window.location.assign('/') }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    const problem = passwordProblem(password, confirmation)
    if (problem) { setError(problem); return }
    pending.current = true; setBusy(true); setError('')
    try {
      if ((await checkPasswordExposure(password)) === 'compromised') {
        setError('This password was found in a data breach. Choose another password.')
        return
      }
      const session = await supabase.auth.getSession()
      if (!session.data.session || !await hasRecovery(session.data.session.access_token)) { setPhase('invalid'); return }
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (assurance.error || !assurance.data) throw new Error('Verification unavailable')
      if (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2') {setPhase('verify'); return}
      const {error} = await supabase.auth.updateUser({password})
      if (error) throw error
      clearRecovery(); setPassword(''); setConfirmation('')
      const signedOut = await supabase.auth.signOut({scope: 'global'})
      if (signedOut.error) await supabase.auth.signOut({scope: 'local'})
      setPhase('saved')
    } catch { setError('We could not update your password. Your entries are still here. Try again or request a new reset link.') }
    finally {pending.current = false; setBusy(false)}
  }
  if (phase === 'verify') return <Verify allowEnroll={false} signOut={() => void leave()} refresh={async () => {try {await prepare(true)} catch {setPhase('invalid')}}}/>
  return <div className="auth"><ConsoleBrand/>{phase === 'checking' ? <p role="status">Checking your reset link…</p> : phase === 'invalid' ? <div className="card"><h1>This reset link is unavailable</h1><p>It may have expired, already been used, or opened in a different browser.</p><Link className="auth-link" to="/forgot-password">Request a new reset link</Link><button type="button" className="secondary" onClick={() => void leave()}>Back to sign in</button></div> : phase === 'saved' ? <div className="card"><h1>Password updated</h1><p>Sign in with your new password to continue.</p><button type="button" className="primary" onClick={() => void leave()}>Continue to sign in</button></div> : <form onSubmit={event => void save(event)}><h1>Choose a new password</h1><p className="auth-note">This changes your Vimbre account password.</p><label>New password<input type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)}/></label><label>Confirm new password<input type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={128} required value={confirmation} onChange={event => setConfirmation(event.target.value)}/></label><button type="button" className="secondary" aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? 'Hide passwords' : 'Show passwords'}</button><p className="auth-note">Use at least 12 characters.</p>{error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button><button type="button" className="secondary" disabled={busy} onClick={() => void leave()}>Cancel</button></form>}</div>
}

