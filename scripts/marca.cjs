// Start the local server with --replay. Replace only the browser's responses.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+(process.env.PORT||8788)
const cases=[
 ['OVC','+RA TSRA FG','Tormenta','tormenta'],
 ['','TS','Tormenta','tormenta'],
 ['BKN','TSGR','Tormenta','tormenta'],
 ['CLR','VCTS','Soleado','soleado'],
 ['OVC','+SHRA BR','Aguacero','lluvia'],
 ['BKN','RA','Lluvia','lluvia'],
 ['OVC','-RA DZ','Lluvia','llovizna'],
 ['OVC','DZ FG','Llovizna','llovizna'],
 ['BKN','BR FG','Niebla','niebla'],
 ['SCT','BR','Bruma','niebla'],
 ['OVC','VCTS VCRA','Nublado','nublado'],
 ['BKN','VCSH','Nublado','nublado'],
 ['SCT','','Parcial','parcial'],
 ['SKC','','Soleado','soleado',6],
 ['SKC','','Soleado','soleado',12],
 ['FEW','','Soleado','soleado',17],
 ['CLR','','Despejado','noche',18],
 ['SKC','','Despejado','noche',5],
 ['SKC','','Despejado','noche',22],
 ['','VCSH','','neutro'],
 ['NSC','','','neutro'],['NCD','','','neutro'],['CAVOK','','','neutro']
]
async function check(browser,width){
 const mobile=width<600
 const p=await browser.newPage({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,
  deviceScaleFactor:mobile?2:1,timezoneId:'Asia/Tokyo',reducedMotion:'no-preference'})
 p.setDefaultTimeout(7000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('https://tile.openstreetmap.org/**',r=>r.abort())
 const sample=await (await p.request.get(base+'/api/v1/overview',{headers:{'X-Popayan-Sky':'1'}})).json()
 assert.equal(sample.mode,'REPLAY')
 let reply=sample
 await p.route('**/api/v1/overview',r=>reply?r.fulfill({json:reply}):r.fulfill({status:503,body:''}))
 await p.clock.install()
 await p.goto(base)
 await p.waitForSelector('.landscape.ready')
 assert.equal(await p.title(),'MeteoPubenza · Clima en Popayán')
 assert.equal(await p.innerText('.brand'),'MeteoPubenza')
 assert.match(await p.innerText('#notice'),/Histórico/)
 assert.ok(await p.evaluate(async()=>{await document.fonts.ready;return document.fonts.check('600 22px Fredoka')}))
 for(const [path,type] of [['/mascotas.webp','image/webp'],['/mascota.png','image/png'],['/vendor/fredoka.ttf','font/ttf']]){
  const asset=await p.request.get(base+path)
  assert.equal(asset.status(),200)
  assert.equal(asset.headers()['content-type'],type)
 }
 const dog=p.locator('.mascot'),chip=p.locator('.condition')
 assert.equal((await dog.boundingBox()).width,mobile?32:42)
 const weather=(cover,weather,hour=12,age=0)=>{
  const d=structuredClone(sample)
  d.mode='LIVE'
  const now=Date.UTC(2026,11,28,5)+hour*3600000
  d.asOf=new Date(now).toISOString()
  const observedAt=new Date(now-age).toISOString()
  for(const s of d.stations.find(s=>s.id==='SKPP').sensors)s.latest.observedAt=observedAt
  d.sky={cover,weather,observedAt}
  return d
 }
 const refresh=async data=>{
  reply=data
  await p.click('#refresh')
  await p.waitForSelector('#refresh:enabled')
 }
 const expect=async(word,version)=>{
  assert.equal(await dog.getAttribute('data-dog'),version)
  assert.equal(await chip.isVisible(),!!word)
  if(word){
   assert.equal(await chip.textContent(),word)
   assert.equal(await chip.locator('svg').count(),1)
  }
 }
 const animations=()=>dog.evaluate(el=>el.getAnimations({subtree:true}).map(a=>a.playState))
 const snap=async name=>{
  if(!process.env.SCREEN_DIR)return
  const area=await p.locator('.weather').boundingBox()
  await p.screenshot({path:process.env.SCREEN_DIR+'/marca-'+width+'-'+name+'.png',
   clip:{x:0,y:0,width:mobile?width:Math.ceil(area.width+2*area.x),height:Math.ceil(area.y+area.height+14)}})
 }
 await p.waitForTimeout(650)
 const captured=new Set()
 const pos=await p.locator('.brand strong').boundingBox()
 for(const [cover,wx,word,version,hour] of cases){
  await refresh(weather(cover,wx,hour))
  await expect(word,version)
  assert.equal((await animations()).length>0,version!=='neutro',version)
  assert.deepEqual(await p.locator('.brand strong').boundingBox(),pos)
  assert.ok(await p.evaluate(()=>{
   const r=s=>document.querySelector(s).getBoundingClientRect()
   return r('.condition').right<=r('.weather').right-4&&r('.brand').right<r('#refresh').left&&document.documentElement.scrollWidth<=innerWidth
  }),word+' '+width)
  if(!captured.has(version)&&!['VCTS','+SHRA BR','-RA DZ'].includes(wx)&&(!hour||hour===12||hour===22)){
   await snap(version)
   captured.add(version)
  }
 }
 assert.equal(captured.size,9)
 for(const [hour,before,after] of [[6,'noche','soleado'],[18,'soleado','noche']]){
  await refresh(weather('CLR','',hour-4/3600))
  assert.equal(await dog.getAttribute('data-dog'),before)
  await p.clock.fastForward(5000)
  assert.equal(await dog.getAttribute('data-dog'),after)
 }
 await refresh(weather('OVC','RA'))
 assert.equal(await p.innerText('#notice'),'')
 const pause=p.locator('.scene-tools button').first()
 await pause.click()
 assert.deepEqual(await animations(),['paused','paused'])
 await refresh(weather('CLR','',23))
 await expect('Despejado','noche')
 assert.ok((await animations()).every(a=>a==='paused'))
 await pause.click()
 assert.ok((await animations()).every(a=>a==='running'))
 await p.emulateMedia({reducedMotion:'reduce'})
 await p.waitForSelector('.mascot[data-still]')
 assert.deepEqual(await animations(),[])
 await p.emulateMedia({reducedMotion:'no-preference'})
 await p.waitForSelector('.mascot:not([data-still])')
 await p.evaluate(()=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:true})
  document.dispatchEvent(new Event('visibilitychange'))
 })
 assert.deepEqual(await animations(),['paused','paused'])
 await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))})
 for(const [section,wx,version] of [['pronostico','RA','lluvia'],['estaciones','FG','niebla'],['fuentes','TS','tormenta']]){
  await p.click('nav [href="#'+section+'"]')
  await p.waitForSelector('nav [aria-current][href="#'+section+'"]')
  await refresh(weather('BKN',wx))
  assert.equal(await dog.getAttribute('data-dog'),version)
 }
 const limit=sample.sources.find(s=>s.id==='metar').freshMinutes*60000
 await refresh(weather('OVC','RA',12,limit-4000))
 await p.clock.fastForward(5000)
 assert.equal(await dog.getAttribute('data-dog'),'neutro')
 await p.click('nav [href="#mapa"]')
 await p.waitForSelector('.weather')
 await expect('','neutro')
 for(const reason of ['expired','error','mismatch','missing','empty']){
  const d=weather('OVC','TSRA',12,reason==='expired'?limit+1:0)
  if(reason==='error')d.sources.find(s=>s.id==='metar').status='ERROR'
  if(reason==='mismatch')d.sky.observedAt='2026-12-01T17:00:00Z'
  if(reason==='missing')delete d.sky
  if(reason==='empty')Object.assign(d.stations.find(s=>s.id==='SKPP').sensors.find(s=>s.sensorId==='temp').latest,{value:null,status:'NO_DATA',observedAt:null})
  d.forecast.hours[0].probability=100
  await refresh(d)
  await expect('','neutro')
  if(reason==='error')assert.match(await p.innerText('#notice'),/METAR/)
  if(reason==='empty')await snap('sin-datos')
 }
 await refresh(null)
 assert.match(await p.innerText('#notice'),/No se pudieron consultar/)
 await expect('','neutro')
 await refresh(sample)
 await expect('Nublado','nublado')
 assert.deepEqual(errors,[])
 await p.close()
 console.log('OK',width,cases.length,'casos, controles, navegación, vigencia y recuperación')
}
;(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{for(const width of [1366,390,320])await check(browser,width)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
