// Local REPLAY only. Simulate LIVE in the browser so no provider is contacted.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+(process.env.PORT||8788)
async function main(){
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{
  const page=await browser.newPage({viewport:{width:1366,height:800},reducedMotion:'reduce'})
  page.setDefaultTimeout(6500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort())
  const overview=await (await page.request.get(base+'/api/v1/overview')).json()
  assert.equal(overview.mode,'REPLAY')
  overview.mode='LIVE'
  const find=id=>overview.stations.find(s=>s.id===id)
  const empty={status:'NO_DATA',value:null,rawTime:null,observedAt:null,receivedAt:null,lastSeen:null}
  const molinos=find('2601700104'),arrayanales=find('0026015040')
  const original=structuredClone(molinos.sensors)
  for(const sensor of molinos.sensors)sensor.sample=empty
  arrayanales.sensors.find(s=>s.sensorId==='0255').sample=empty
  let calls=0
  await page.route('**/api/v1/overview',r=>{calls++;return r.fulfill({json:overview})})
  await page.route('**/api/v1/radar',async r=>{
   const json=await (await r.fetch()).json()
   json.mode='LIVE'
   json.checkedAt='2026-12-29T20:05:20Z'
   return r.fulfill({json})
  })
  await page.clock.install({time:new Date()})
  await page.goto(base)
  const go=async name=>{
   await page.click('nav [href="#'+name+'"]')
   await page.waitForSelector('nav [aria-current][href="#'+name+'"]')
  }
  const tick=async()=>{
   const n=calls
   await page.clock.fastForward(61000)
   await page.waitForTimeout(250)
   return calls-n
  }
  const expectTime=async t=>page.waitForFunction(expected=>document.querySelector('#frameTime').textContent.includes(expected),t)
  await expectTime('14:56')
  await page.waitForSelector('.site')
  const baseline=await tick()
  await go('estaciones')
  await page.waitForSelector('#history table')
  const table=await page.waitForSelector('#history table')
  const inStation=await tick()
  assert.ok(await table.evaluate(t=>t.isConnected))
  await go('mapa')
  const afterStation=await tick()
  await go('pronostico')
  await page.click('summary')
  const details=await page.waitForSelector('.model details[open]')
  const inTable=await tick()
  assert.ok(await details.evaluate(d=>d.isConnected&&d.open))
  await go('mapa')
  const afterTable=await tick()
  const counts={baseline,inStation,afterStation,inTable,afterTable}
  console.log('Consultas por minuto',counts)
  await page.waitForFunction(()=>window.radarReport.products.composite.sequence)
  await page.route('**/api/v1/radar/composite/*.png',r=>r.abort())
  await page.selectOption('#product','composite')
  await page.getByText(/No se pudo cargar la imagen/).waitFor()
  const failure=await page.innerText('#state')
  console.log('Imagen interrumpida',failure)
  assert.equal(await page.locator('.leaflet-echo-pane img').count(),0)
  assert.deepEqual(counts,{baseline:1,inStation:1,afterStation:1,inTable:1,afterTable:1})
  assert.match(failure,/Sin imagen/)
  assert.doesNotMatch(failure,/\d+:\d+|Antigua/)
  assert.equal(await page.innerText('#frameTime'),'—')
  await page.unroute('**/api/v1/radar/composite/*.png')
  await page.click('#refresh')
  await expectTime('14:50')
  await page.waitForSelector('.leaflet-echo-pane img')
  const doc=await (await page.request.get(base+'/api/v1/radar')).json()
  const prev=doc.products.composite.sequence.frames.at(-2).url
  await page.route(base+prev,r=>r.abort())
  await page.click('#prev')
  await page.getByText(/Se conserva el fotograma anterior/).waitFor()
  await expectTime('14:50')
  assert.equal(await page.locator('.leaflet-echo-pane img').count(),1)
  console.log('OK recuperación y conservación del fotograma anterior')
  const marker=page.locator('.site[data-station="2601700104"]')
  await marker.waitFor()
  assert.match(await marker.getAttribute('aria-label'),/Sin datos/)
  assert.equal(await page.locator('.site.unavailable').count(),1)
  assert.match(await page.innerText('a.rain[href*="2601700104"]'),/Sin datos/)
  assert.match(await page.innerText('a.rain[href*="0026015010"]'),/0 mm/)
  await marker.focus();await page.keyboard.press('Enter')
  await page.waitForSelector('.leaflet-popup')
  assert.match(await page.innerText('.leaflet-popup'),/Sin datos/)
  await page.click('.detail')
  await page.waitForSelector('#sensor')
  assert.match(await page.innerText('.station[aria-current]'),/Sin datos/)
  await page.click('.station[href="#estaciones/0026015040"]')
  await page.waitForSelector('#sensor option[value="0255"]',{state:'attached'})
  assert.match(await page.textContent('#sensor option[value="0255"]'),/Sin datos/)
  await go('mapa')
  molinos.sensors=original
  molinos.sensors[0].sample={...find('0026015010').sensors[0].sample,value:0,status:'UNVERIFIED_TIME'}
  await page.click('#refresh')
  await page.waitForSelector('.site[data-station="2601700104"]:not(.unavailable)')
  assert.match(await page.innerText('a.rain[href*="2601700104"]'),/0 mm/)
  const air=find('SKPP').sensors.find(s=>s.sensorId==='temp')
  const temp=air.latest
  air.latest=empty
  await page.click('#refresh')
  await page.waitForSelector('.site.air.unavailable')
  assert.match(await page.getAttribute('.site.air','aria-label'),/Sin datos de temperatura/)
  air.latest={...temp,status:'STALE'}
  await page.click('#refresh')
  await page.waitForSelector('.site.air.stale')
  assert.match(await page.getAttribute('.site.air','aria-label'),/Desactualizado/)
  await page.setViewportSize({width:320,height:844})
  await go('estaciones')
  await page.click('.station[href="#estaciones/0026015040"]')
  await page.selectOption('#sensor','0255')
  await page.waitForSelector('#sensor option[value="0255"]:checked',{state:'attached'})
  await page.waitForSelector('.station[aria-current][href="#estaciones/0026015040"]')
  assert.ok(await page.locator('.station[aria-current]').evaluate(el=>{
   const box=el.getBoundingClientRect(),strip=el.parentElement.getBoundingClientRect()
   return box.left>=strip.left&&box.right<=strip.right
  }),'estación visible después de cambiar el sensor')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'ancho móvil')
  assert.deepEqual(errors,[])
  console.log('OK estaciones, presión ausente, cero y recuperación')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
