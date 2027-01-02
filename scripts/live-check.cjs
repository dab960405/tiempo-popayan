// Optional integration check for an already-running local LIVE instance.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+(process.env.PORT||8787)
async function run(){
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#summary .climate')
  assert.equal((await (await page.request.get(base+'/api/v1/overview')).json()).mode,'LIVE')
  assert.doesNotMatch(await page.innerText('#notice'),/Histórico/)
  const response=await page.request.get(base+'/api/v1/radar')
  const radar=await response.json()
  assert.equal(radar.mode,'LIVE')
  for(const product of Object.values(radar.products)){
   assert.notEqual(product.status,'ARCHIVE')
   if(product.status==='NO_DATA')assert.equal(product.sequence,null)
  }
  if(!radar.products.munchique.sequence&&!radar.products.composite.sequence)assert.equal(await page.locator('.leaflet-echo-pane img').count(),0)
  await page.click('nav [href="#fuentes"]')
  await page.waitForSelector('.source')
  console.log('LIVE',await page.locator('.source .pill').allTextContents(),radar.products.munchique.cause)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
