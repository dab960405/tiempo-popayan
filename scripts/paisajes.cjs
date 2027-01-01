// node scripts/paisajes.cjs · local --replay only. Synthetic reports never leave this page.
'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const url='http://127.0.0.1:'+(process.env.PORT||8788)
async function run(){
  const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',args:['--disable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'})
    page.setDefaultTimeout(8000)
    const errors=[],loads=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{
      if(r.url().includes('/landscapes/'))loads.push(r.status())
      if(r.url().startsWith(url)&&r.status()>=400)errors.push(r.url())
    })
    await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
    const sample=await (await page.request.get(url+'/api/v1/overview',{headers:{'X-Popayan-Sky':'1'}})).json()
    assert.equal(sample.mode,'REPLAY')
    assert.equal(sample.sky?.weather,'VCSH')
    await page.goto(url)
    await page.waitForSelector('.landscape.ready')
    await page.waitForSelector('.leaflet-echo-pane img')
    assert.deepEqual(loads,[200])
    await page.getByRole('button',{name:'Reanudar paisajes'}).waitFor()
    const stage=page.locator('.landscape')
    const next=page.getByRole('button',{name:'Siguiente paisaje'})
    const seen=new Set()
    for(let i=0;i<9;i++){
      const scene=await stage.getAttribute('data-scene')
      seen.add(scene)
      const result=await page.evaluate(data=>{
        const c=document.querySelector('.landscape canvas')
        const t=data.stations.find(v=>v.id==='SKPP').sensors.find(v=>v.sensorId==='temp').latest
        const src=data.sources.find(v=>v.id==='metar')
        const snapshot=(cover,weather='',status='FRESH')=>{
          data.sky={cover,weather,observedAt:data.asOf}
          t.status=status
          dispatchEvent(new CustomEvent('weather',{detail:{isMap:true,data}}))
          const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data
          let hash=1
          for(let k=0;k<a.length;k+=64)hash=Math.imul(31,hash)+a[k]|0
          return hash
        }
        const times=new Set()
        let count=0
        for(const hour of [4,6,8,12,15,17.8,18.6,22]){
          data.asOf=new Date(Date.UTC(2026,11,28,5,Math.round(hour*60))).toISOString()
          data.stations.find(v=>v.id==='SKPP').sensors.forEach(v=>v.latest.observedAt=data.asOf)
          const states=[snapshot('CLR'),snapshot('SCT'),snapshot('BKN'),snapshot('OVC'),snapshot('OVC','DZ'),
            snapshot('OVC','-RA'),snapshot('OVC','RA'),snapshot('OVC','+RA'),snapshot('OVC','+TSRA'),snapshot('OVC','FG')]
          if(new Set(states).size!==states.length)throw Error('indistinct frames '+hour+' '+states)
          times.add(states[1]);count+=states.length
          if(snapshot('BKN','VCSH')!==states[2])throw Error('vicinity rendered as rain')
        }
        const neutral=snapshot('')
        if(snapshot('OVC','+RA','STALE')!==neutral)throw Error('stale')
        src.status='ERROR'
        if(snapshot('OVC','+TSRA')!==neutral)throw Error('error')
        src.status='OK'
        data.sky=null
        data.forecast.hours[0].probability=100
        dispatchEvent(new CustomEvent('weather',{detail:{isMap:true,data}}))
        const pixels=c.toDataURL()
        if(snapshot('')!==neutral||c.toDataURL()!==pixels)throw Error('forecast became observation')
        return [times.size,count]
      },sample)
      assert.deepEqual(result,[8,80])
      console.log(scene,result)
      await next.click()
      await page.waitForFunction(prev=>document.querySelector('.landscape').dataset.scene!==prev,scene)
      assert.equal(await stage.locator('canvas').count(),1)
    }
    assert.equal(seen.size,9)
    assert(loads.every(n=>n===200))
    for(const width of [320,360,390,510,690,768,820,1024,1366]){
      await page.setViewportSize({width,height:844})
      await page.waitForTimeout(150)
      assert(await page.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect()
        const tools=box('.scene-tools'),link=box('.weather a'),area=box('.weather')
        return (link.right<=tools.left||link.top>=tools.bottom)&&tools.right<=area.right&&link.bottom<=area.bottom+1&&document.documentElement.scrollWidth<=innerWidth
      }),'controls at '+width)
    }
    await page.click('#refresh')
    await page.waitForSelector('#refresh:enabled')
    const pixels=()=>stage.locator('canvas').first().evaluate(c=>c.toDataURL())
    const still=await pixels()
    await page.waitForTimeout(400)
    assert.equal((await pixels())===still,true)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.waitForTimeout(450)
    assert.notEqual((await pixels())===still,true)
    await page.getByRole('button',{name:'Pausar paisajes'}).click()
    const paused=await pixels()
    await page.waitForTimeout(400)
    assert.equal((await pixels())===paused,true)
    await page.click('#play')
    await page.waitForFunction(()=>Number(document.querySelector('#seek').value)>=1)
    await page.click('#play')
    assert.deepEqual(errors,[])
    console.log('OK 720 combinations, defaults, motion, controls, radar')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
