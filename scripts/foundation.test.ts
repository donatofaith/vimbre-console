import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { pages, roleNames, date } from '../src/permissions'
const sql=readFileSync('supabase/migrations/20261022060908_console_foundation.sql','utf8')
describe('Console boundary',()=>{
 it('uses a dedicated non-login runtime role without content grants',()=>{
  expect(sql).toContain('create role console_backend nologin noinherit nobypassrls')
  for(const table of ['decisions','actions','role_items','captures','capture_items','responsibility_notes'])expect(sql).not.toMatch(new RegExp('grant[^;]*on public\\.'+table,'i'))
  expect(sql).toContain("identity->>'aal' is distinct from 'aal2'")
  const idleMigration=readFileSync('supabase/migrations/20261112053511_console_two_hour_idle_timeout.sql','utf8')
  expect(idleMigration).toContain("'private.console_request(text,text,integer)'::regprocedure")
  expect(idleMigration).toContain("'private.console_stage_one(text,jsonb)'::regprocedure")
  expect(idleMigration).toContain("'2 hours'")
 })
 it('requires explicit staff and keeps denied audit writes committed',()=>{
  expect(sql).toContain('from public.staff_members where user_id=uid and active')
  expect(sql).not.toContain('user_metadata')
  expect(sql).toContain("values(uid,safe_action,'denied');return jsonb_build_object")
  expect(sql).toContain('before update or delete on public.staff_activity_log')
 })
 it('does not ship service credentials or direct account queries to the browser',()=>{
  const client=readFileSync('src/api.ts','utf8')
  expect(client).not.toMatch(/SERVICE_ROLE|\.from\(/)
  expect(readFileSync('supabase/functions/console-api/index.ts','utf8')).not.toMatch(/SERVICE_ROLE|\.from\(/)
 })
 it('offers direct task labels and proper dates',()=>{
  expect(pages.map(p=>p.label)).toEqual(['Today','Companies','People','Billing','Money','Investor update','Forecast','Company health','AI costs','AI settings','Reporting settings','Support','Messages to users','Pages','Blog','Marketing and SEO','Analytics','Careers','Staff management','Activity log','Capture channels','System status'])
  expect(Object.keys(roleNames)).toHaveLength(6)
  expect(date('2026-10-20T00:00:00Z')).toBe('20 Oct 2026')
  expect(date(null)).toBe('Not recorded')
 })
})



