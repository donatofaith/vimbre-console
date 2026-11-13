declare global {const Deno:{env:{get(name:string):string|undefined};serve(handler:(request:Request)=>Response|Promise<Response>):void}}
import {beforeAll,beforeEach,describe,it,expect,vi}from 'vitest'
const mocks=vi.hoisted(()=>({rpc:vi.fn(),service:vi.fn(),getUser:vi.fn(),createUser:vi.fn(),updateUser:vi.fn(),listFactors:vi.fn(),deleteFactor:vi.fn(),send:vi.fn()}))
vi.mock('@supabase/supabase-js',()=>({createClient:(_url:string,key:string)=>key==='service'?{rpc:mocks.service,auth:{admin:{createUser:mocks.createUser,updateUserById:mocks.updateUser,mfa:{listFactors:mocks.listFactors,deleteFactor:mocks.deleteFactor}}}}:{rpc:mocks.rpc,auth:{getUser:mocks.getUser}}}))
let handler:(request:Request)=>Promise<Response>
beforeAll(async()=>{vi.stubGlobal('Deno',{env:{get:(key:string)=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',BREVO_TRANSACTIONAL_KEY:'fixture-brevo',VIMBRE_REMINDER_SENDER:'sender@example.invalid'}as Record<string,string>)[key]},serve:(fn:typeof handler)=>{handler=fn}});vi.stubGlobal('fetch',mocks.send);await import('../supabase/functions/console-staff-access/index')})
beforeEach(()=>{vi.clearAllMocks();mocks.send.mockReset();mocks.getUser.mockResolvedValue({data:{user:{id:'caller',email_confirmed_at:'2026-01-01'}},error:null});mocks.rpc.mockResolvedValue({data:{ok:false,code:'access_denied'},error:null});mocks.service.mockResolvedValue({data:null,error:null});mocks.createUser.mockResolvedValue({data:{user:{id:'new-staff'}},error:null});mocks.updateUser.mockResolvedValue({error:null})})
const request=(body:unknown,token='fixture',origin='https://admin.vimbre.com')=>new Request('https://fixture.invalid/functions/v1/console-staff-access',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
describe('staff Auth write boundary',()=>{
 it('rejects an unknown origin or unsigned staff action',async()=>{expect((await handler(request({action:'invite'},'fixture','https://other.invalid'))).status).toBe(403);expect((await handler(request({action:'invite'},''))).status).toBe(401);expect(mocks.send).not.toHaveBeenCalled();expect(mocks.createUser).not.toHaveBeenCalled()})
 it('requires the database Owner/MFA guard before inviting or resetting a factor',async()=>{for(const action of ['invite','reset_mfa']){const r=await handler(request({action,user_id:'target',role:'owner'}));expect(r.status).toBe(400)}expect(mocks.send).not.toHaveBeenCalled();expect(mocks.deleteFactor).not.toHaveBeenCalled()})
 it('rejects unavailable invitation tokens without creating an Auth account',async()=>{const r=await handler(request({action:'accept',token:'a'.repeat(64),password:'fixture-password-long'},''));expect(r.status).toBe(400);expect(mocks.createUser).not.toHaveBeenCalled()})
 it('takes the new account email only from the trusted invitation',async()=>{mocks.service.mockResolvedValue({data:{id:'invite',email:'invited@example.invalid',full_name:'Invited staff'},error:null});const r=await handler(request({action:'accept',token:'a'.repeat(64),password:'fixture-password-long',email:'attacker@example.invalid',role:'owner'},''));expect(r.status).toBe(200);expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({email:'invited@example.invalid',email_confirm:true,app_metadata:{console_invite_hash:expect.stringMatching(/^[a-f0-9]{64}$/)}}));expect(mocks.createUser.mock.calls[0][0]).not.toHaveProperty('user_metadata');expect(mocks.updateUser).toHaveBeenCalledWith('new-staff',{app_metadata:{console_invite_hash:null}});expect(await r.json()).toEqual({ok:true});expect(mocks.send).toHaveBeenCalledTimes(1);
  expect(mocks.send).toHaveBeenCalledWith(
    expect.stringMatching(/^https:\/\/api\.pwnedpasswords\.com\/range\/[A-F0-9]{5}$/),
    expect.objectContaining({headers:{'Add-Padding':'true'}})
  )
 })
 it('rejects known leaked passwords before account creation',async()=>{
  mocks.service.mockResolvedValue({data:{id:'invite',email:'invited@example.invalid',full_name:'Invited staff'},error:null})
  const password='fixture-password-long'
  const hex=[...new Uint8Array(await crypto.subtle.digest('SHA-1',new TextEncoder().encode(password)))].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
  mocks.send.mockResolvedValue(new Response(hex.slice(5)+':42'))
  const r=await handler(request({action:'accept',token:'a'.repeat(64),password},''))
  expect(r.status).toBe(400)
  expect(await r.json()).toMatchObject({ok:false,code:'password_exposed'})
  expect(mocks.createUser).not.toHaveBeenCalled()
 })
})
