import { describe, expect, it } from 'vitest'
import { isConsoleOriginAllowed } from '../supabase/functions/console-api/origin'

describe('Console API permitted origins', () => {
 it('accepts production and local origins', () => {
  for (const origin of ['https://admin.vimbre.com','https://vimbre-console.vercel.app','http://localhost:5173']) expect(isConsoleOriginAllowed(origin)).toBe(true)
 })
 it('accepts freshly generated Console previews without manually updating Edge Function allowlists', () => {
  for (const origin of [
   'https://vimbre-console-7rn2o414f-donato-faiths-projects.vercel.app',
   'https://vimbre-console-git-fix-mfa-donato-faiths-projects.vercel.app',
  ]) expect(isConsoleOriginAllowed(origin)).toBe(true)
 })
 it('keeps unrelated and spoofed origins blocked', () => {
  for (const origin of [
   'https://malicious.vercel.app',
   'https://vimbre-console-7rn2o414f-attacker.vercel.app',
   'https://vimbre-console-7rn2o414f-donato-faiths-projects.vercel.app.evil.test',
   'http://vimbre-console-7rn2o414f-donato-faiths-projects.vercel.app',
   'https://vimbre-console-7rn2o414f-donato-faiths-projects.vercel.app/mfa'
  ]) expect(isConsoleOriginAllowed(origin)).toBe(false)
 })
 it('preserves configured additional origin and originless nonbrowser requests', () => {
  expect(isConsoleOriginAllowed('https://console-preview.example.test','https://console-preview.example.test')).toBe(true)
  expect(isConsoleOriginAllowed(null)).toBe(true)
 })
})
