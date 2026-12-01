const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {fixtureToken}=require('./browser-auth-fixture.cjs')
;(async()=>{
 const {createServer}=await import('vite')
 const server=await createServer({server:{host:'127.0.0.1',port:5173,strictPort:true}})
 await server.listen()
 const browser=await chromium.launch({headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}})
  const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message))
  let role='owner'
  const user={id:'11111111-1111-4111-8111-111111111111',email:'owner@example.invalid',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString(),app_metadata:{},user_metadata:{}}
  const metrics={visitors:42,newVisitors:22,returningVisitors:20,sessions:52,pageViews:91,engagementSeconds:75,eventCount:100,keyEvents:10,engagedSessions:40}
  const draft={slug:'fixture-page',title:'Fixture page',description:'A fixture page for FAQ verification only.',seoTitle:'',metaDescription:'',canonical:'',robots:'index,follow',navigationLabel:'',showHeader:false,showFooter:false,includeInSitemap:true,sections:[{heading:'Introduction',paragraphs:['Existing page content.']}]}
  let record={id:'22222222-2222-4222-8222-222222222222',slug:draft.slug,draft,published:null,status:'draft',revision:1,first_published_at:null}
  await page.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),name=new URL(req.url()).pathname.split('/').pop()
   let a={};try{a=req.postDataJSON()||{}}catch{}
   let data={ok:true}
   if(name==='token')data={access_token:fixtureToken(user),refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user}
   else if(name==='user')data=user
   else if(name==='console-api'){
    if(a.page==='analytics_realtime'){assert(['owner','growth'].includes(role));data={ok:true,data:{visitors:3}}}
    else if(a.page==='analytics'){
     calls.push(a.search);assert(['owner','growth'].includes(role))
     const [startDate,endDate]=a.search.split(':')
     data={ok:true,data:{ranges:{current:{startDate,endDate},previous:{startDate,endDate}},current:metrics,previous:metrics,trend:[{label:'20261124',value:42}],countries:[{label:'Nigeria',value:42}],cities:[],devices:[{label:'mobile',value:42}],pages:[{label:'/',value:91,visitors:42}],blog:[{label:'/blog/fixture',value:12,visitors:10}],clicks:[{label:'/blog/fixture',value:4,event:'blog_cta_click'}],traffic:[{label:'Organic Search',value:30}],limited:false,generatedAt:new Date().toISOString()}}
    }else data={ok:true,data:{name:'Alex',role,permissions:{today:'full'}}}
   }else if(name==='console_pages'){
    assert.equal(role,'owner')
    if(a.p_action==='list')data={ok:true,data:{rows:[{id:record.id,slug:record.slug,title:record.draft.title,status:record.status,revision:record.revision,has_changes:false}]}}
    else if(a.p_action==='get')data={ok:true,data:record}
    else if(a.p_action==='save'){assert.equal(a.p_revision,record.revision);record={...record,draft:a.p_data,revision:record.revision+1};data={ok:true,data:record}}
    else if(a.p_action==='publish'){record={...record,published:record.draft,status:'published',revision:record.revision+1,first_published_at:new Date().toISOString()};data={ok:true,data:record}}
    else throw Error('Unexpected page operation '+a.p_action)
   }
   await route.fulfill({contentType:'application/json',body:JSON.stringify(data)})
  })
  await page.goto('http://127.0.0.1:5173/analytics')
  await page.getByLabel('Email address',{exact:true}).fill(user.email)
  await page.getByLabel('Password',{exact:true}).fill('fixture-password')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.getByRole('heading',{name:'Analytics',exact:true}).waitFor()
  await page.getByRole('heading',{name:'Active visitors',exact:true}).waitFor()
  assert.equal(await page.locator('.analytics-metrics .analytics-metric').first().locator('strong').innerText(),'42')
  await page.getByRole('button',{name:'7 days',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('.analytics-metrics .analytics-metric strong')?.textContent==='42')
  assert(calls.length>=2)
  for(const days of ['30 days','90 days','This month','Last month']){await page.getByRole('button',{name:days,exact:true}).click();await page.getByRole('heading',{name:'Active visitors',exact:true}).waitFor()}
  await page.getByRole('heading',{name:'Event count',exact:true}).waitFor()
  await page.getByRole('heading',{name:'Engaged sessions',exact:true}).waitFor()
  await page.getByRole('heading',{name:'Traffic sources',exact:true}).waitFor()
  await page.getByText('Organic Search',{exact:true}).waitFor()
  await page.locator('.analytics-live strong').filter({hasText:'3'}).waitFor()
  for(const width of [390,820,1440]){
   await page.setViewportSize({width,height:900})
   assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'Analytics overflow '+width)
  }
  await page.goto('http://127.0.0.1:5173/pages')
  await page.getByRole('button',{name:'Edit page',exact:true}).click()
  const editor=page.getByRole('textbox',{name:'Section rich text editor'})
  await editor.evaluate(el=>{el.focus();el.textContent='Keep this linked phrase inside the sentence.';el.dispatchEvent(new InputEvent('input',{bubbles:true}));const r=document.createRange();r.setStart(el.firstChild,10);r.setEnd(el.firstChild,23);const s=getSelection();s.removeAllRanges();s.addRange(r)})
  await page.getByRole('button',{name:'Link',exact:true}).click()
  await page.getByLabel('Link URL (HTTPS only)',{exact:true}).fill('https://example.com/guide')
  await page.getByRole('button',{name:'Apply link',exact:true}).click()
  const preview=page.getByLabel('Formatted content preview')
  await preview.getByRole('link',{name:'linked phrase',exact:true}).waitFor()
  assert.equal(await preview.locator('.blog-rich-content p').count(),1)
  assert.equal(await preview.locator('.blog-rich-content p').innerText(),'Keep this linked phrase inside the sentence.')
  await page.getByRole('button',{name:'Add question',exact:true}).click()
  await page.getByLabel('Question',{exact:true}).fill('What is Vimbre?')
  await page.getByLabel('Answer',{exact:true}).fill('Work continuity software.')
  await page.getByRole('button',{name:'Preview page',exact:true}).click()
  await page.getByRole('dialog',{name:'Page preview'}).getByRole('heading',{name:'What is Vimbre?'}).waitFor()
  await page.getByRole('button',{name:'Close preview',exact:true}).click()
  await page.getByRole('button',{name:'Save draft',exact:true}).click()
  await page.getByText('Page draft saved.',{exact:true}).waitFor()
  assert.equal(record.draft.sections[0].paragraphs.length,1)
  assert.deepEqual(record.draft.faq,[{question:'What is Vimbre?',answer:'Work continuity software.'}])
  await page.getByRole('button',{name:'Publish page',exact:true}).click()
  await page.getByText('Page published and available at https://vimbre.com/fixture-page',{exact:true}).waitFor()
  assert.deepEqual(record.published.faq,record.draft.faq)
  await page.getByRole('button',{name:'Back to pages',exact:true}).click()
  await page.getByRole('button',{name:'Edit page',exact:true}).click()
  assert.equal(await page.getByLabel('Question',{exact:true}).inputValue(),'What is Vimbre?')
  await page.getByRole('button',{name:'Remove section',exact:true}).click()
  await page.getByLabel(/Page description/).fill('')
  await page.getByRole('button',{name:'Save draft',exact:true}).click()
  await page.getByText('Page draft saved.',{exact:true}).waitFor()
  assert.deepEqual(record.draft.sections,[])
  assert.equal(record.draft.description,'')
  role='growth';await page.goto('http://127.0.0.1:5173/analytics')
  await page.getByRole('heading',{name:'Active visitors',exact:true}).waitFor()
  assert.equal(await page.getByRole('link',{name:'Pages',exact:true}).count(),0)
  role='finance';await page.goto('http://127.0.0.1:5173/analytics')
  await page.getByRole('heading',{name:'You do not have access',exact:true}).waitFor()
  assert.equal(await page.getByRole('link',{name:'Analytics',exact:true}).count(),0)
  assert.equal(errors.length,0,errors.join('\n'))
  console.log('Analytics and FAQ browser verification passed: dates, aggregate rendering, responsive layout, Owner/Growth access, Finance denial, FAQ preview/save/publish/reopen. All data mocked; no live publication.')
 }finally{await browser.close();await server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
