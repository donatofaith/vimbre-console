import {describe,it,expect,vi} from 'vitest'
import {analyticsRole,dateRanges,credentials,analyticsReport,projectReport,runInGroups,normalizeReport,publishedPaths,projectChannels} from '../supabase/functions/console-api/analytics'
describe('analytics safeguards',()=>{
 it('allows only Owner and Growth',()=>{expect(analyticsRole('owner')).toBe(true);expect(analyticsRole('growth')).toBe(true);for(const role of ['support','finance','engineering','customer_success',null,'custom'])expect(analyticsRole(role)).toBe(false)})
 it('validates dates and computes equal previous range',()=>{const now=Date.UTC(2026,10,24);expect(dateRanges('2026-11-17:2026-11-23',now)?.previous).toEqual({startDate:'2026-11-10',endDate:'2026-11-16'});for(const date of ['2026-02-30:2026-03-02','2026-01-01:2026-11-23','2026-11-23:2026-11-01','2026-11-24:2026-11-25','today:yesterday'])expect(dateRanges(date,now)).toBeNull()})
 it('does not fabricate values if unconfigured',async()=>{expect(await analyticsReport('2026-01-01:2026-01-07',()=>undefined)).toEqual({status:503,body:{ok:false,code:'ga4_not_configured'}})})
 it('rejects invalid credentials without exposing them',async()=>{const env=(name:string)=>({GA4_PROPERTY_ID:'not-a-property',GA4_CLIENT_EMAIL:'private@example.com',GA4_PRIVATE_KEY:'SECRET-CANARY'} as Record<string,string>)[name];expect(()=>credentials(env)).toThrow('ga4_invalid_credentials');expect(JSON.stringify(await analyticsReport('2026-01-01:2026-01-07',env))).not.toContain('SECRET-CANARY')})
 it('filters private paths and low-volume cities',()=>{const row=(key:string,v:string,second?:string)=>({dimensionValues:[{value:key},{value:second}],metricValues:[{value:v},{value:'10'}]});expect(projectReport({rows:[row('/app/private-id','40'),row('/blog/a-safe-post','10'),row('/blog/a?token=secret','20')]},'blog')).toEqual([{label:'/blog/a-safe-post',value:10,visitors:10}]);expect(projectReport({rows:[row('Nigeria','2','Lagos'),row('Nigeria','8','Ibadan')]},'city')).toEqual([{label:'Ibadan, Nigeria',value:8}])})
 it('rejects malformed signing keys without calling Google',async()=>{const spy=vi.spyOn(globalThis,'fetch');try{const r=await analyticsReport('2026-01-01:2026-01-07',name=>({GA4_PROPERTY_ID:'123',GA4_CLIENT_EMAIL:'service@test.iam.gserviceaccount.com',GA4_PRIVATE_KEY:'not-a-key'} as Record<string,string>)[name],publishedPaths([],[]));expect(r.body).toEqual({ok:false,code:'ga4_invalid_credentials'});expect(spy).not.toHaveBeenCalled()}finally{spy.mockRestore()}})
})

describe('GA4 concurrency control',()=>{
 it('bounds concurrent report calls and preserves their order',async()=>{
  let active=0,peak=0
  const values=await runInGroups(Array.from({length:11},(_,i)=>async()=>{active++;peak=Math.max(peak,active);await Promise.resolve();active--;return i}))
  expect(peak).toBe(4);expect(values).toEqual(Array.from({length:11},(_,i)=>i))
 })
 it('waits for the active group and does not launch later requests after an upstream failure',async()=>{
  const later=vi.fn(async()=>3);let settled=false
  await expect(runInGroups([async()=>{throw Error('ga4_quota')},async()=>{await Promise.resolve();settled=true;return 2},later],2)).rejects.toThrow('ga4_quota')
  expect(settled).toBe(true);expect(later).not.toHaveBeenCalled()
 })
})

describe('GA4 empty report handling',()=>{
 it('accepts a successful headerless report without inventing metrics',()=>{
  const r=normalizeReport({kind:'analyticsData#runReport',metadata:{}})
  expect(projectReport(r,'trend')).toEqual([])
  expect(r.rows).toEqual([])
 })
 it('rejects invalid or nonempty headerless payloads',()=>{
  expect(()=>normalizeReport({})).toThrow('ga4_unavailable')
  expect(()=>normalizeReport({kind:'analyticsData#runReport',metadata:{},rows:[{}]})).toThrow('ga4_unavailable')
 })
})

describe('published analytics scope',()=>{
 it('includes verified CMS and posts while excluding private/reserved routes',()=>{
  const result=publishedPaths([{slug:'new-public-guide'},{slug:'app'},{slug:'login'},{slug:'other'},{slug:'bad/path'},{slug:'bad?token=secret'}],[{slug:'new-post'}])
  expect([...result.paths]).toContain('/new-public-guide')
  expect([...result.paths]).toContain('/blog/new-post')
  expect([...result.paths]).not.toContain('/app')
  expect([...result.paths]).not.toContain('/other')
  expect(()=>publishedPaths(null,[])).toThrow('ga4_catalog_unavailable')
  expect(projectReport({rows:[{dimensionValues:[{value:'/new-public-guide'}],metricValues:[{value:'5'}]},{dimensionValues:[{value:'/app/private'}],metricValues:[{value:'99'}]}]},'pages',result.paths)).toEqual([{label:'/new-public-guide',value:5,visitors:null}])
 })
 it('returns only recognized aggregate traffic channel names',()=>{expect(projectChannels({rows:[{dimensionValues:[{value:'Organic Search'}],metricValues:[{value:'3'}]},{dimensionValues:[{value:'private@example.com'}],metricValues:[{value:'9'}]}]})).toEqual([{label:'Organic Search',value:3}])})
})
