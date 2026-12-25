// Stage 4 browser regression: mocks network requests; never uses real staff sessions or finances.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {createServer}=require('vite')
const user={id:'11111111-1111-4111-8111-111111111111',email:'billing-qa@example.invalid',aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-11-01T00:00:00Z',app_metadata:{},user_metadata:{},factors:[{id:'factor',factor_type:'totp',status:'verified'}]}
const tokenFor=(aal)=>[
 Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),
 Buffer.from(JSON.stringify({aud:'authenticated',sub:user.id,role:'authenticated',aal,session_id:'session-fixture',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000)})).toString('base64url'),
 Buffer.from('fixture-signature').toString('base64url')
].join('.')
;(async()=>{
 const server=await createServer({server:{host:'127.0.0.1',port:5173,strictPort:true}})
 await server.listen()
 const browser=await chromium.launch({headless:true})
 try{
  const page=await browser.newPage({viewport:{width:390,height:840}})
  page.setDefaultTimeout(12000)
  const pageErrors=[]
  page.on('pageerror',e=>pageErrors.push(e.message))
  let mfa=false
  let diagnosticRequests=0
  const mockPaths=[]
  await page.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),url=new URL(req.url())
   mockPaths.push(url.pathname)
   let args={}
   try{args=req.postDataJSON()||{}}catch{}
   let data={ok:true,data:{}},status=200
   if(url.pathname.endsWith('/token'))data={access_token:tokenFor('aal1'),refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user}
   else if(url.pathname.endsWith('/user'))data=user
   else if(url.pathname.endsWith('/challenge'))data={id:'challenge',expires_at:9999999999}
   else if(url.pathname.endsWith('/verify')){mfa=true;data={access_token:tokenFor('aal2'),refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user}}
   else if(url.pathname.endsWith('/console-api')){
    if(!mfa)data={ok:false,code:'mfa_required'}
    else if(args.page==='self'||args.page==='touch')data={ok:true,data:{name:'Billing QA',role:'owner',permissions:{billing:'full',today:'full',investor:'view'}}}
    else data={ok:true,data:{}}
   }
   else if(url.pathname.endsWith('/console_support_actions')){
    if(args.p_action==='billing_list')data={ok:true,data:{subscriptions:[],invoices:[]}}
    else data={ok:true,data:[]}
   }
   else if(url.pathname.endsWith('/console_billing_sync_status')){
    diagnosticRequests++
    data={ok:true,data:{observed_at:'2026-11-20T12:00:00Z',source:'database_observations_only',vimbre_live_event_count:0,vimbre_last_event_at:null,console_live_event_count:0,console_last_live_event_at:null,console_live_subscription_count:0,console_active_subscription_count:0,console_trialing_subscription_count:0,console_last_subscription_at:null,console_invoice_count:0,console_paid_invoice_count:0,console_last_invoice_at:null,vimbre_billing_account_count:7,vimbre_accounts_with_subscription_count:0,provider_reachability_checked:false,provider_webhook_endpoint_checked:false}}
   }
   else if(url.pathname.endsWith('/console_ledger_actions')){
    data={ok:true,data:{accounts:[],journals:[],trial_balance:[],currency:'GBP',limited_to:100,manual_only:true}}
   }
   else if(url.pathname.endsWith('/console_bank_reconcile')){
    data={ok:true,data:{profiles:[],statements:[],candidates:[],currency:'GBP',manual_only:true,max_items:250}}
   }
   await route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'http://127.0.0.1:5173','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,x-supabase-api-version'},body:JSON.stringify(data)})
  })
  await page.goto('http://127.0.0.1:5173/billing')
  await page.getByLabel('Email address',{exact:true}).fill(user.email)
  await page.getByLabel('Password',{exact:true}).fill('fixture-secret')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.getByRole('heading',{name:'Verify your sign in',exact:true}).waitFor({timeout:6000}).catch(async error=>{
   console.error('Auth debug UI:',(await page.locator('body').innerText()).slice(0,1800))
   const diagnose=await page.evaluate(async()=>{
    const client=(await import('/src/api.ts')).supabase
    const record={}
    for(const step of ['getSession','getAuthenticatorAssuranceLevel']){
     try{
      const response=step==='getSession'?await client.auth.getSession():await client.auth.mfa.getAuthenticatorAssuranceLevel()
      record[step]={error:response.error?.message||null,hasSession:!!response.data?.session,level:response.data?.currentLevel,next:response.data?.nextLevel}
     }catch(e){record[step]={error:String(e)}}
    }
    return record
   })
   console.error('Auth client diagnostics:',diagnose)
   console.error('Auth debug requests:',mockPaths)
   console.error('Auth browser errors:',pageErrors)
   throw error
  })
  assert.equal(diagnosticRequests,0,'No billing records may load before MFA')
  await page.getByLabel('Verification code').fill('123456')
  await page.getByRole('button',{name:'Verify',exact:true}).click()
  await page.getByRole('heading',{name:'Billing',exact:true}).waitFor()
  await page.getByRole('heading',{name:'Billing data status',exact:true}).waitFor()
  await page.getByText('No live billing events have been recorded in either system.',{exact:false}).waitFor()
  assert(diagnosticRequests>0,'Owner billing diagnostics should load after MFA')
  const mrr=page.locator('.billing-kpis article').first()
  assert.equal(await mrr.locator('strong').innerText(),'No paid plans yet','Missing subscription data is not paid revenue')
  for(const width of [320,360,390,768,1024]){
   await page.setViewportSize({width,height:900})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Billing viewport overflow: '+width)
  }
  await page.getByRole('button',{name:'Accounting',exact:true}).click()
  await page.getByRole('heading',{name:'General ledger',exact:true}).waitFor()
  await page.getByText('No manual journals recorded yet.').waitFor()
  await page.getByRole('button',{name:'Bank reconciliation',exact:true}).click()
  await page.getByRole('heading',{name:'Bank reconciliation',exact:true}).waitFor()
  assert.deepEqual(pageErrors,[],'No browser-side errors')
  console.log('Stage 4: MFA gate, billing diagnostic isolation, verified-revenue empty state, ledger navigation and mobile widths passed. Network mocked; no customer data or transactions changed.')
 }finally{await browser.close();await server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
