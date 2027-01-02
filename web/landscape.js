// Popayán · foregrounds are unwarped transparent cuts of the supplied art.
// Positions and light anchors use the original aspect ratio at 465 units wide.
(() => {
'use strict'
const scenes = [
  ['torre-b87e3eb7', .75, [[339,72,5],[217,160,6],[276,144,3],[120,155,3],[176,114,3],[251,131,3]]],
  ['morro-9e993a28', .63, [[286,116,1],[138,187,2],[155,188,2],[195,199,2],[244,192,2],[263,216,2],[333,192,1],[390,176,2],[310,200,2],[422,208,2],[351,190,2],[366,245,2]]],
  ['belen-84bc31e9', .57, [[267,131,5],[252,201,7],[285,201,7],[383,201,4],[430,168,3]]],
  ['puente-45686395', .69, [[261,125,4],[327,134,5],[397,143,4],[189,109,2]]],
  ['esquina-4cdede6f', .615, [[286,141,6],[236,150,5],[193,154,4],[329,144,5],[402,172,3],[373,159,4],[155,167,3],[286,213,7],[226,218,4],[345,214,4]]],
  ['plaza-a5249294', .73, [[341,96,6],[334,40,4],[329,210,6],[378,210,6],[405,213,7],[207,184,2],[24,167,3],[302,209,5]]],
  ['farol-4c3c7b4c', .72, [[232,87,9],[120,151,5],[318,155,2],[377,189,2],[388,190,2],[339,154,3],[402,110,3],[415,110,3]]],
  ['capilla-d1fec155', .64, [[253,175,6],[296,72,3],[298,134,5],[371,182,4],[421,161,4],[175,193,2]]],
  ['portada-ab35ae44', .32, [[130,70,4],[146,70,3],[215,116,5],[201,206,6],[253,206,6],[327,185,4],[395,153,4],[350,211,4]]]
]

// Civil-time art direction, local Colombia time. Interpolate through midnight.
// hour, zenith, low sky, horizon, exposure, warm light, street lighting
const light = [
  [0,  '091331','202858','495282',.14,0,1],
  [4.5,'111839','34366c','766c9e',.2,0,.9],
  [5.6,'454388','bc799c','ffc48b',.42,.55,.65],
  [6.2,'707fd0','ffae95','ffe9af',.73,1,.24],
  [7.5,'529ce4','93d4f2','fff1c9',.95,.42,0],
  [10, '318fdf','9ddcfc','fff8da',1,.12,0],
  [12.3,'187acc','78ccfa','e5faff',1.04,0,0],
  [15, '337fdb','8ed5fd','fff5d6',1,.18,0],
  [17, '567cca','f7b78d','ffe1a8',.89,.78,.06],
  [17.9,'614e9a','f28878','ffcd75',.66,1,.46],
  [18.55,'342f73','9d5b9c','ff9881',.36,.58,.86],
  [19.25,'151a49','37306c','a16490',.22,.15,1],
  [21, '0b1237','19285d','504780',.16,0,1],
  [24, '091331','202858','495282',.14,0,1]
]
const rgb = hex => [0,2,4].map(i => parseInt(hex.slice(i,i+2),16))
const mix = (a,b,f) => a+(b-a)*f
const blend = (a,b,f) => a.map((v,i) => mix(v,b[i],f))
const color = (a,opacity=1) => 'rgba('+a.map(Math.round).join(',')+','+opacity+')'
const clamp = x => Math.max(0,Math.min(1,x))
function daylight(hour){
  const j=light.findIndex(row=>row[0]>hour), a=light[j-1], b=light[j]
  const f=(hour-a[0])/(b[0]-a[0])
  const [top,mid,low]=[1,2,3].map(i=>blend(rgb(a[i]),rgb(b[i]),f))
  return {top,mid,low,day:mix(a[4],b[4],f),warm:mix(a[5],b[5],f),lamps:mix(a[6],b[6],f)}
}

// Only concurrent fresh SKPP readings. Never use forecast probabilities,
// radar colours, dewpoint or undated rain samples to infer current weather.
const rainLevel={drizzle:.16,light:.32,moderate:.63,heavy:1}
function conditions(data,now){
  const plain={cloud:null,rain:0,fog:0,storm:false,wind:0}
  const metar=data.sources.find(s=>s.id==='metar')
  const airport=data.stations.find(p=>p.id==='SKPP')
  const temp=airport?.sensors.find(s=>s.sensorId==='temp')?.latest
  const age=now-Date.parse(temp?.observedAt)
  if(metar?.status!=='OK'||temp?.status!=='FRESH'||!Number.isFinite(temp.value)||
      !(age>=0 && age<=metar.freshMinutes*60000))return plain
  plain.expiresAt=Date.parse(temp.observedAt)+metar.freshMinutes*60000
  const wind=airport.sensors.find(s=>s.sensorId==='wspd')?.latest
  if(wind?.status==='FRESH'&&wind.observedAt===temp.observedAt&&Number.isFinite(wind.value))
    plain.wind=clamp(wind.value/24)
  const sky=data.sky
  if(!sky||sky.observedAt!==temp.observedAt)return plain
  const cover=new Map([['SKC',0],['CLR',0],['FEW',.22],['SCT',.46],['BKN',.76],['OVC',1]])
  plain.cloud=cover.get(sky.cover)??null
  for(const group of (sky.weather||'').split(/\s+/)){
    // VC is vicinity only. TS without precipitation is not a rain report.
    if(/^[-+]?TS(?:RA|DZ|GR|GS|RAGR|RAGS|RADZ|DZRA)?$/.test(group))plain.storm=true
    if(/^(?:MI|BC|PR|FZ)?FG$/.test(group))plain.fog=.82
    if(group==='BR')plain.fog=Math.max(plain.fog,.38)
    if(/^[-+]?(?:TS|SH|FZ)?(?:RA|DZ|RADZ|DZRA|RAGR|RAGS)$/.test(group)){
      const amount=group.includes('DZ')&&!group.includes('RA')?rainLevel.drizzle:
        group[0]==='+'?rainLevel.heavy:group[0]==='-'?rainLevel.light:rainLevel.moderate
      plain.rain=Math.max(plain.rain,amount)
    }
  }
  return plain
}

const daytime=hour=>hour>=6&&hour<18
// Labels, mascot and canvas all use the same validated METAR. A missing
// cloud amount (including CAVOK/NSC/NCD alone) cannot establish clear sky.
function presentation(wx,hour){
  if(wx.storm)return ['Tormenta','tormenta','bolt']
  if(wx.rain===rainLevel.heavy)return ['Aguacero','lluvia','rain']
  if(wx.rain===rainLevel.moderate)return ['Lluvia','lluvia','rain']
  if(wx.rain===rainLevel.light)return ['Lluvia','llovizna','rain']
  if(wx.rain)return ['Llovizna','llovizna','drop']
  if(wx.fog)return [wx.fog>.5?'Niebla':'Bruma','niebla','fog']
  if(wx.cloud===null)return []
  if(wx.cloud>.5)return ['Nublado','nublado','cloud']
  if(wx.cloud>.3)return ['Parcial','parcial','partial']
  return daytime(hour)?['Soleado','soleado','sun']:['Despejado','noche','moon']
}

function layer(w,h){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  return el.getContext('2d')
}
function fill(c,paint,x,y,w,h){
  c.fillStyle=paint;c.fillRect(x,y,w,h)
}
function gradient(c,h,stops){
  const g=c.createLinearGradient(0,0,0,h)
  for(const [k,col] of stops)g.addColorStop(k,col)
  return g
}
function glow(c,x,y,r,col,a,aspect=1){
  c.save();c.translate(x,y);c.scale(1,aspect)
  const g=c.createRadialGradient(0,0,0,0,0,r)
  g.addColorStop(0,color(col,a));g.addColorStop(.36,color(col,a*.48));g.addColorStop(1,color(col,0))
  fill(c,g,-r,-r,r*2,r*2);c.restore()
}
function noise(seed){
  return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
}

// Diffuse light, edge illumination and pools of lamplight are anchored
// to the original architecture, never to the viewport.
function landscape(img,scene,w,h,sun,light,wx){
  const ctx=layer(w,h)
  const scale=Math.min(h*.96/img.height,w*1.13/img.width)
  const width=img.width*scale,height=img.height*scale
  const x=Math.max(w-width,Math.min(w-width*.58,w*.72-scene[1]*width)), y=h-height
  ctx.drawImage(img,x,y,width,height)
  const {day,warm,lamps}=light
  const pixels=ctx.getImageData(0,0,w,h),p=pixels.data
  const cloud=wx.cloud?? .45, shade=clamp(cloud*.47+wx.rain*.4+(wx.storm ? .31:0))
  const exposure=day*(1-.29*shade), amber=warm*(1-shade)
  for(let i=0;i<p.length;i+=4){
    if(!p[i+3])continue
    const u=(i/4%w)/w, v=(i/4/w|0)/h
    const r=p[i],g=p[i+1],b=p[i+2],l=(r+g*2+b)/4
    const face=clamp((l-80)/160), local=1-Math.abs(u-sun)
    const direct=face*local*amber
    const diffuse=(1-exposure)*(.72+face*.28)
    const wet=wx.rain*clamp((v-.76)*6)
    const lum=exposure*(1-.19*wet)
    p[i]=r*lum*(1-.08*shade)+diffuse*19+direct*89+lamps*face*local*30
    p[i+1]=g*lum*(1-.08*amber)+diffuse*29+direct*28+lamps*face*16
    p[i+2]=b*lum*(1-.29*amber)+diffuse*(53+46*face)+shade*11+wet*14
    p[i+3]*=clamp((u*w-x)/(.115*w))
  }
  ctx.putImageData(pixels,0,0)
  ctx.globalCompositeOperation='source-atop'
  if(lamps>.03){
    const size=width/465
    for(const [ax,ay,r] of scene[2]){
      const px=x+ax*size,py=y+ay*size,k=r*size
      glow(ctx,px,py,k*5,[254,149,79],lamps*.36)
      glow(ctx,px,py,k*1.58,[255,182,86],lamps*.86,1.2)
      ctx.fillStyle=color([255,230,154],lamps*.93)
      if(scene===scenes[4] || scene===scenes[1]){
        for(const dx of [-.54,.09])ctx.fillRect(px+dx*k,py-k*.82,k*.45,k*1.56)
      }else{
        ctx.beginPath()
        ctx.ellipse(px,py,k*.42,k*.57,0,0,Math.PI*2);ctx.fill()
      }
      if(wx.rain&&py>h*.5)glow(ctx,px,h*.94,k*1.5,[246,175,85],lamps*.51*wx.rain,2.7)
    }
  }
  ctx.globalCompositeOperation='source-over'
  return ctx.canvas
}

// Draw banks into a seamless offscreen strip. Each frame only moves the
// strip, with two depths and speeds, while buildings stay perfectly still.
function bank(w,h,l,cover,near){
  if(!cover)return null
  const ctx=layer(w,h),rnd=noise(near?56:93)
  const count=Math.ceil(cover*(near?5:8))
  const bright=blend([87,95,138],[255,255,249],l.day)
  const white=blend(bright,[255,190,151],l.warm*.65)
  const dark=blend([31,34,72],[116,152,186],l.day)
  const heavy=clamp((cover-.55)*2.2)
  for(let k=0;k<count;k++){
    const x=(k+rnd())*w/count, base=h*((near ? .39:.25)+.12*rnd()-.16*heavy)
    const d=h*(.14+.09*rnd()+heavy*.13)*(near?1:.78)
    const lumps=[]
    for(let i=-5;i<=5;i++){
      const r=d*(.1+.85*(1-Math.abs(i)/6))*(.68+rnd()*.55)
      lumps.push([i*d*.4,r])
    }
    const paint=ctx.createLinearGradient(0,base-d,0,base+d*.36)
    paint.addColorStop(0,color(blend(white,dark,heavy*.38),near ? .97:.87))
    paint.addColorStop(.67,color(blend(white,dark,.30+heavy*.57),.86))
    paint.addColorStop(1,color(dark,0))
    for(const off of [-w,0,w]){
      ctx.beginPath()
      for(const [u,r] of lumps){
        const cx=x+off+u
        ctx.moveTo(cx-r,base);ctx.ellipse(cx,base,r,r*.83,0,Math.PI,2*Math.PI);ctx.ellipse(cx,base,r,r*.25,0,0,Math.PI)
      }
      ctx.fillStyle=paint;ctx.fill()
    }
  }
  return ctx.canvas
}
function compose(img,scene,w,h,hour,wx){
  const l=daylight(hour), sky=layer(w,h), random=noise(381)
  const sun=.71+.19*Math.sin((hour-12)*Math.PI/12)
  const sy=.43-.31*Math.sin(Math.PI*clamp((hour-6)/12))
  const over=clamp(Math.max((wx.cloud?? .5)-.3,0)+wx.fog*.42+wx.rain*.58+(wx.storm ? .6:0))
  const haze=blend([37,43,76],[123,153,180],l.day)
  const grey=blend([60,68,115],[206,222,233],l.day)
  const high=blend(l.top,haze,over),low=blend(l.low,grey,over)
  fill(sky,gradient(sky,h,[[0,color(high)],[.39,color(blend(l.mid,grey,over))],[.69,color(low)],[1,color(haze)]]),0,0,w,h)
  if(wx.cloud!==null && wx.cloud<.7 && !wx.rain && !wx.storm && !wx.fog){
    if(!daytime(hour)&&l.lamps>.55){
      for(let i=0;i<56;i++){
        const x=random()*w,y=random()*h*.59,r=random()*h*.004+.4
        glow(sky,x,y,r*2.1,[255,251,216],l.lamps*random())
      }
    }
    if(daytime(hour)){
      glow(sky,sun*w,sy*h,h*.47,[255,202,116],.51)
      glow(sky,sun*w,sy*h,h*.19,[255,248,188],.8)
      sky.fillStyle='#fff9d5';sky.beginPath();sky.arc(sun*w,sy*h,h*.078,0,Math.PI*2);sky.fill()
    }
  }else if(l.warm)glow(sky,w*sun,h*.38,w*.49,[255,164,101],l.warm*.53*(1-over),.55)
  const cover=wx.cloud??(wx.rain||wx.storm ? .71 : 0)
  const cloudLayers=[bank(w,h,l,cover,false),bank(w,h,l,cover,true)]
  const front=landscape(img,scene,w,h,sun,l,wx)
  const drops=Array.from({length:Math.round(wx.rain*142)},()=>[random(),random(),random()*.7+.4])
  function precip(c,t,near){
    if(!drops.length)return
    const slant=.058+.39*wx.wind
    c.beginPath()
    for(const [u,v,z] of drops){
      if((z>.75)!==near)continue
      const travel=t*z*(1.5+wx.rain*1.2)
      const y=((v+travel)%1.1-.1)*h,x=((u+100-travel*slant*h/w)%1.12-.06)*w
      const len=z*h*(.032+wx.rain*.061)
      c.moveTo(x,y);c.lineTo(x-len*slant,y+len)
    }
    c.lineWidth=Math.max(1,h*(near ? .003:.002))
    c.strokeStyle=near?'rgba(222,243,255,.56)':'rgba(230,245,255,.3)';c.stroke()
  }
  return (c,t)=>{
    c.drawImage(sky.canvas,0,0)
    cloudLayers.forEach((strip,i)=>{
      if(!strip)return
      const x=Math.round(t*(.003+wx.wind*.025)*(i?1:.6)*w)%w
      c.drawImage(strip,x,0);if(x)c.drawImage(strip,x-w,0)
    })
    // Distant diffuse storm light. No sudden flash or strobe.
    if(wx.storm)glow(c,w*.79,h*.2,w*.3,[215,210,255],.14+.24*Math.pow(Math.max(0,Math.cos(t*.81)),8),.44)
    if(wx.rain)fill(c,'rgba(31,47,82,'+(.08+wx.rain*.26)+')',0,0,w,h)
    if(wx.fog)fill(c,color(grey,.62*wx.fog),0,0,w,h)
    precip(c,t,false)
    c.drawImage(front,0,0)
    if(wx.fog){
      fill(c,gradient(c,h,[[0,color(grey,.07)],[.74,color(grey,wx.fog*.62)],[1,color(grey,.1)]]),0,0,w,h)
      glow(c,(.7+.2*Math.sin(t*.2))*w,h*.73,w*.55,grey,.48*wx.fog,.18)
    }
    precip(c,t,true)
  }
}

const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const rotation=36000
const stage=document.createElement('div')
stage.className='landscape'
stage.setAttribute('aria-hidden','true')
const canvas=document.createElement('canvas')
const ctx=canvas.getContext('2d',{alpha:false})
if(ctx)stage.append(canvas)
const controls=document.createElement('div')
controls.className='scene-tools'
controls.innerHTML='<button type="button"></button><button type="button"></button>'
const [pause,next]=controls.children
function button(btn,label,d){
  btn.title=label;btn.setAttribute('aria-label',label)
  btn.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="'+d+'"/></svg>'
}
button(next,'Siguiente paisaje','M6 4 17 12 6 20ZM18 4H20V20H18Z')
let paused=reduce.matches
function label(){
  button(pause,paused?'Reanudar paisajes':'Pausar paisajes',paused?'M6 3 20 12 6 21Z':'M5 4H10V20H5ZM14 4H19V20H14Z')
}
label()
let data,received,mapActive=false,visible=false,active=-1,image,busy=false,skip=0
let draw,key,frame,timer,sleep,elapsed=0,rotationTime=0,lastTick=0,animate=false
function stop(){
  clearTimeout(timer);clearTimeout(sleep);cancelAnimationFrame(frame);lastTick=0
}
function showing(){
  return ctx&&mapActive&&data&&visible&&!document.hidden&&stage.isConnected&&stage.clientWidth>0
}
const mascot=document.querySelector('.mascot')
function update(){
  stop()
  // The header remains visible on every route, even when the canvas sleeps.
  const dt=data?.mode==='LIVE'?Math.max(0,Date.now()-received):0
  const now=Date.parse(data?.asOf)+dt
  const time=new Date(now-5*3600000) // Colombia, UTC−5
  const hour=time.getUTCHours()+time.getUTCMinutes()/60
  const wx=Number.isFinite(now)?conditions(data,now):null
  const [word,dog='neutro',symbol]=wx?presentation(wx,hour):[]
  if(mascot.dataset.dog!==dog)mascot.dataset.dog=dog
  mascot.toggleAttribute('data-still',paused||reduce.matches||document.hidden)
  const chip=document.querySelector('.condition')
  if(chip){
    chip.hidden=!word
    if(chip.textContent!==(word||''))chip.innerHTML=word?icon(symbol)+word:''
  }
  if(wx&&data.mode==='LIVE'&&!document.hidden){
    const expiry=wx.expiresAt?wx.expiresAt-now+1:Infinity
    timer=setTimeout(update,Math.min(60000-now%60000+25,expiry))
  }
  if(!wx||!showing())return
  if(!image){advance();return}
  const scale=Math.min(2,devicePixelRatio||1,1000/stage.clientWidth)
  const w=Math.round(stage.clientWidth*scale),h=Math.round(stage.clientHeight*scale)
  if(!w||!h)return
  const state=JSON.stringify([active,w,h,hour,wx])
  if(state!==key){
    key=state
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    draw=compose(image,scenes[active],w,h,hour,wx)
    animate=!!(wx.rain||wx.fog||wx.storm||(wx.cloud&&wx.wind))
    stage.dataset.scene=scenes[active][0].split('-')[0]
    draw(ctx,elapsed)
  }
  if(!paused)schedule()
}
function schedule(){
  sleep=setTimeout(()=>{frame=requestAnimationFrame(tick)},animate?37:500)
}
function tick(now){
  if(!lastTick)lastTick=now
  const delta=now-lastTick
  if(delta>=35){
    lastTick=now
    elapsed+=Math.min(delta,600)/1000
    rotationTime+=Math.min(delta,600)
    if(rotationTime>=rotation&&!busy){rotationTime=0;advance()}
    if(animate)draw(ctx,elapsed)
  }
  schedule()
}
async function advance(){
  if(busy||!showing())return
  busy=true
  const dest=(active+1+skip)%scenes.length
  const pic=new Image()
  pic.decoding='async'
  pic.src='/landscapes/'+scenes[dest][0]+'.webp'
  try{
    await pic.decode()
    if(!showing())return
    let cover
    if(image&&!paused&&!reduce.matches&&canvas.animate){
      cover=document.createElement('canvas')
      cover.width=canvas.width;cover.height=canvas.height
      cover.getContext('2d').drawImage(canvas,0,0)
      stage.append(cover)
    }
    skip=0;active=dest;image=pic;rotationTime=0
    update()
    stage.classList.add('ready')
    if(cover){
      const fade=cover.animate([{opacity:1},{opacity:0}],{duration:1250,easing:'ease-in-out'})
      fade.onfinish=fade.oncancel=()=>cover.remove()
    }
  }catch{
    // Keep the previous complete frame if a file cannot be decoded.
    skip=(skip+1)%scenes.length
    if(!image){
      stage.classList.remove('ready')
      if(skip&&showing())sleep=setTimeout(advance,450)
    }
  }finally{busy=false}
}
function setMotion(value){
  paused=value
  if(paused)for(const fade of stage.getAnimations({subtree:true}))fade.finish()
  label();update()
}
next.onclick=advance
pause.onclick=()=>setMotion(!paused)
reduce.addEventListener('change',()=>setMotion(reduce.matches))
document.addEventListener('visibilitychange',update)
const observer=new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting
  update()
})
observer.observe(stage)
new ResizeObserver(update).observe(stage)
window.addEventListener('weather',event=>{
  const {data:latest,isMap}=event.detail
  if(data!==latest){data=latest;received=Date.now()}
  const panel=document.querySelector('.weather')
  mapActive=!!(isMap&&data&&panel&&ctx)
  if(mapActive&&stage.parentElement!==panel){
    panel.prepend(stage)
    panel.append(controls)
  }
  update()
})
})()
