// Ejecutar contra --replay con Playwright y Chrome. No cambia el archivo histórico.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+(process.env.PORT||8788)
async function check(){
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},locale:'es-CO',hasTouch:true,reducedMotion:'reduce'})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('https://tile.openstreetmap.org/**',r=>r.abort())
  const data=await (await p.request.get(base+'/api/v1/overview')).json()
  assert.equal(data.mode,'REPLAY')
  const fmt=new Intl.NumberFormat('es-CO',{maximumFractionDigits:3})
  const go=async name=>{await p.click('nav a[href="#'+name+'"]');await p.waitForSelector('nav a[aria-current][href="#'+name+'"]')}
  const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'ancho '+p.url())
  await p.goto(base)
  await p.waitForSelector('.leaflet-echo-pane img')
  await p.waitForSelector('.temp')
  await p.waitForSelector('#product:enabled')
  for(const width of [320,390,768,820,960,1024,1366]){
   await p.setViewportSize({width,height:844})
   await p.waitForTimeout(300)
   await fit()
   const result=await p.evaluate(()=>{
    const rect=id=>document.querySelector(id).getBoundingClientRect()
    const miss=Array.from(document.querySelectorAll('.site')).filter(el=>{
     const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
     return document.elementFromPoint(x,y)?.closest('.site')!==el
    })
    return {overlap:rect('#map').bottom>rect('.timeline').top+1,miss:miss.map(m=>m.dataset.station)}
   })
   console.log('mapa',width,result)
   assert.equal(result.overlap,false)
   assert.deepEqual(result.miss,[])
   const unlabeled=await p.evaluate(()=>Array.from(document.querySelectorAll('button,select,input')).filter(el=>!el.labels?.length&&!el.getAttribute('aria-label')&&!el.textContent.trim()).map(el=>el.id))
   assert.deepEqual(unlabeled,[])
  }
  await p.setViewportSize({width:390,height:844})
  await p.waitForTimeout(350)
  await p.tap('#layers')
  await p.check('#urban')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#estimateFlag')
  assert(await p.locator('#layers:focus').count())
  await p.selectOption('#product','composite')
  await p.waitForSelector('#estimateFlag',{state:'hidden'})
  await p.waitForFunction(()=>document.querySelector('#frameTime').innerText.includes('14:50'))
  assert(await p.isVisible('.ramp'))
  await p.click('#expand')
  for(let i=0;i<34;i++){
   await p.keyboard.press('Tab')
   assert(await p.evaluate(()=>!!document.activeElement.closest('#scene')),'foco fuera del mapa')
  }
  await p.keyboard.press('Escape')
  await p.waitForSelector('#expand[aria-pressed="false"]')
  console.log('OK controles, capas, estimación, teclado y foco')
  await go('pronostico')
  for(const n of [12,24,48]){
   await p.click('[data-period="'+n+'"]')
   const rows=data.forecast.hours.slice(0,n)
   const t=rows.map(r=>r.temperature),pr=rows.map(r=>r.probability)
   const texts=await p.locator('.outlook b').allTextContents()
   assert.deepEqual(texts,[fmt.format(Math.min(...t))+' °C',fmt.format(Math.max(...t))+' °C',fmt.format(Math.max(...pr))+' %'])
   assert.deepEqual(await p.locator('.chart .chance').allTextContents(),pr.map(v=>fmt.format(v)+' %'))
   await fit()
  }
  await go('fuentes')
  await p.locator('.source summary').first().click()
  await p.click('#refresh')
  await p.waitForSelector('#refresh:enabled')
  assert.equal(await p.locator('.source details[open]').count(),1)
  await fit()
  console.log('OK pronóstico por ventana y diagnóstico persistente')
  await go('mapa')
  const sample=structuredClone(data)
  sample.mode='LIVE'
  sample.stations[0].sensors[0].latest.status='STALE'
  sample.forecast.hours[1].temperature=null
  sample.forecast.hours[0].probability=null
  sample.forecast.status='DEGRADED'
  await p.route('**/api/v1/overview',r=>r.fulfill({json:sample}))
  await p.click('#refresh')
  await p.waitForSelector('.site.air.stale')
  assert.match(await p.innerText('.when'),/Desactualizado/)
  assert.match(await p.innerText('.upcoming'),/Parcial/)
  assert.equal((await p.locator('.hours b').allTextContents())[1],'—')
  assert.equal((await p.locator('.hours div > span').allTextContents())[0],'—')
  sample.forecast.hours=[]
  sample.forecast.status='EXPIRED'
  await p.click('#refresh')
  await p.waitForSelector('.upcoming .empty')
  assert.match(await p.innerText('.upcoming'),/Vencido/)
  await go('pronostico')
  assert.equal(await p.locator('.outlook').count(),0)
  await p.unroute('**/api/v1/overview')
  await p.click('#refresh')
  await p.waitForSelector('.outlook')
  await fit()
  assert.deepEqual(errors,[])
  console.log('OK lectura antigua, parcial, nulos, vencimiento y recuperación')
 }finally{await browser.close()}
}
check().catch(error=>{console.error(error);process.exitCode=1})
