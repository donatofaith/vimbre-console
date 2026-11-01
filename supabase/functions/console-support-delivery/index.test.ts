import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({create:vi.fn(),user:vi.fn(),rpc:vi.fn(),fetch:vi.fn(),env:vi.fn()}))
vi.mock('@supabase/supabase-js',()=>({createClient:mocks.create}))
let handle:(request:Request)=>Promise<Response>
beforeEach(async()=>{
 vi.resetModules();vi.clearAllMocks()
 mocks.env.mockImplementation((name:string)=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'public-fixture',BREVO_TRANSACTIONAL_KEY:'private-fixture'}[name]))
 vi.stubGlobal('Deno',{env:{get:mocks.env},serve:(handler:typeof handle)=>{handle=handler}})
 vi.stubGlobal('fetch',mocks.fetch)
 mocks.create.mockReturnValue({auth:{getUser:mocks.user},rpc:mocks.rpc})
 mocks.user.mockResolvedValue({data:{user:{email_confirmed_at:'2026-11-01'}},error:null})
 mocks.rpc.mockResolvedValue({data:{ok:true,data:{ticket:{customer_email:'customer@example.invalid',ticket_number:7,created_at:'2026-11-01T10:00:00Z'},delivery:[]}},error:null})
 mocks.fetch.mockResolvedValue(Response.json({transactionalEmails:[]}))
 await import('./index')
})
afterEach(()=>vi.unstubAllGlobals())
const request=()=>new Request('https://fixture.invalid',{method:'POST',headers:{Authorization:'Bearer staff-jwt'},body:JSON.stringify({ticket_id:'11111111-1111-4111-8111-111111111111'})})
describe('delivery endpoint entrypoint',()=>{
 it('uses caller scoped database authorization and never reads a service key',async()=>{expect((await handle(request())).status).toBe(200);expect(mocks.user).toHaveBeenCalledWith('staff-jwt');expect(mocks.create.mock.calls[0][1]).toBe('public-fixture');expect(mocks.create.mock.calls[0][2].global.headers.Authorization).toBe('Bearer staff-jwt');expect(mocks.rpc).toHaveBeenCalledWith('console_support_actions',{p_action:'support_detail',p_payload:{ticket_id:'11111111-1111-4111-8111-111111111111'}});expect(mocks.env.mock.calls.some(([name])=>name.includes('SERVICE'))).toBe(false);expect(mocks.fetch.mock.calls[0][1].method).toBe('GET')})
 it('rejects an unverified identity without reading a ticket or provider logs',async()=>{mocks.user.mockResolvedValue({data:{user:{}},error:null});expect((await handle(request())).status).toBe(401);expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.fetch).not.toHaveBeenCalled()})
 it('preserves the MFA denial from the real RPC boundary',async()=>{mocks.rpc.mockResolvedValue({data:{ok:false,code:'mfa_required'},error:null});expect((await handle(request())).status).toBe(403);expect(mocks.fetch).not.toHaveBeenCalled()})
 it('does not query Brevo after a database authorization error',async()=>{mocks.rpc.mockResolvedValue({data:null,error:Error('denied')});expect((await handle(request())).status).toBe(403);expect(mocks.fetch).not.toHaveBeenCalled()})
})
