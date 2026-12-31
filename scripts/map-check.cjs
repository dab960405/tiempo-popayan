// Visual smoke test on a local instance. Only loads the current map view.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+(process.env.PORT||8787)
async function main(){
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY,bypass:'localhost,127.0.0.1'}:undefined,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  let failed=false
  page.on('requestfailed',r=>{if(!failed&&r.url().startsWith('https://tile.openstreetmap.org/')){failed=true;console.log('Tile',r.failure().errorText)}})
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('.leaflet-echo-pane img',{timeout:16000})
  await page.waitForTimeout(6200)
  const snapshot=async name=>{
   if(process.env.SCREEN_DIR)await page.screenshot({path:process.env.SCREEN_DIR+'/'+name+'.png'})
   console.log(name,await page.locator('.leaflet-tile-loaded').count(),await page.innerText('#cartoNote'),await page.innerText('#frameTime'),await page.innerText('#state'))
  }
  await snapshot('municipio')
  await page.click('#city')
  await page.waitForTimeout(6500)
  await snapshot('ciudad')
  await page.selectOption('#product','composite')
  await page.waitForSelector('.leaflet-echo-pane img')
  console.log('compuesto',await page.innerText('#frameTime'),await page.innerText('#state'))
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
