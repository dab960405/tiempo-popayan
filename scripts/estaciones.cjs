// Run on a local REPLAY instance. The simulated clock affects the browser only.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+(process.env.PORT||8788)
async function main(){
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion:'reduce',locale:'es-CO'})
  page.setDefaultTimeout(5500)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  const data=await (await page.request.get(base+'/api/v1/overview')).json()
  assert.equal(data.mode,'REPLAY')
  const snap=async name=>{if(process.env.SCREEN_DIR)await page.screenshot({path:process.env.SCREEN_DIR+'/'+name+'.png'})}
  await page.goto(base)
  await page.waitForSelector('.site.air')
  await page.waitForSelector('.leaflet-echo-pane img')
  await page.tap('#expand')
  const mismatches=[]
  await page.tap('#town')
  await page.waitForTimeout(380)
  for(const station of data.stations){
   const marker=page.locator('.site[data-station="'+station.id+'"]')
   const b=await marker.boundingBox()
   if(station.id==='SKPP')await snap('municipio-horizontal')
   await page.touchscreen.tap(Math.round(b.x+b.width/2),Math.round(b.y+b.height/2))
   await page.waitForSelector('.leaflet-popup a.detail')
   await page.waitForTimeout(350)
   const href=await page.getAttribute('.detail','href')
   const hit=await page.locator('.detail').evaluate(a=>{
    const b=a.getBoundingClientRect()
    return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('a')===a
   })
   console.log(station.name,href,hit)
   if(href.split('/')[1]!==station.id||!hit)mismatches.push(station.name)
   if(station.id==='0026027200')await snap('ficha-horizontal')
   await page.tap('.leaflet-popup-close-button')
   await page.waitForSelector('.leaflet-popup',{state:'hidden'})
  }
  await page.waitForSelector('.timeline')
  await page.tap('#expand')
  await page.setViewportSize({width:1366,height:800})
  let failed=false,radarDown=false,calls=0
  data.mode='LIVE'
  await page.route('**/api/v1/overview',r=>{
   calls++
   return failed?r.fulfill({status:503,body:'{}'}):r.fulfill({json:data})
  })
  await page.route('**/api/v1/radar',r=>radarDown?r.fulfill({status:503,body:'{}'}):r.continue())
  await page.clock.install({time:new Date()})
  await page.reload()
  await page.waitForSelector('.site.air')
  await page.click('#city')
  await page.click('.site.air')
  await page.waitForSelector('.detail')
  await page.locator('.detail').focus()
  const temp=data.stations.find(p=>p.id==='SKPP').sensors.find(s=>s.sensorId==='temp')
  const ticks=[]
  for(const value of [temp.latest.value,21]){
   temp.latest.value=value
   const before=calls
   await page.clock.fastForward(61000)
   await page.waitForTimeout(350)
   const text=await page.locator('.leaflet-popup').allTextContents()
   ticks.push(calls>before&&text.length===1&&text[0].includes(value+' °C')&&await page.locator('.detail:focus').count()===1)
  }
  console.log('Ficha conservada con lectura y foco',ticks)
  const reload=async()=>{
   await page.click('#refresh')
   await page.waitForSelector('#refresh:enabled')
   await page.waitForTimeout(250)
  }
  failed=true
  await reload()
  await page.click('nav [href="#fuentes"]')
  await page.waitForTimeout(300)
  await snap('fuentes-parcial')
  console.log('Resumen 503',await page.innerText('#notice'),await page.locator('.source').count())
  assert.deepEqual(mismatches,[])
  assert.deepEqual(ticks,[true,true])
  assert.match(await page.innerText('#notice'),/No se pudieron consultar/)
  assert.match(await page.innerText('#page'),/Cerro Munchique/)
  assert.equal(await page.locator('.leaflet-echo-pane img').count(),1)
  assert.match(await page.innerText('#page'),/Compuesto nacional/)
  assert.equal(await page.locator('.source').count(),1)
  radarDown=true
  await reload()
  assert.match(await page.innerText('#page'),/No se pudo actualizar el radar/)
  radarDown=false
  await reload()
  assert.doesNotMatch(await page.innerText('#page'),/No se pudo actualizar el radar/)
  failed=false
  await reload()
  assert.equal(await page.locator('.source').count(),4)
  assert.doesNotMatch(await page.innerText('#notice'),/Histórico|No se pudieron consultar/)
  assert.deepEqual(errors,[])
  console.log('OK selección, actualización, error parcial y recuperación')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
