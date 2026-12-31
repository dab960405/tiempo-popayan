'use strict'
;(()=>{
const scene=$('#scene'), city=[2.449,-76.612], reduced=matchMedia('(prefers-reduced-motion: reduce)')
const map=L.map('map',{zoomControl:false,attributionControl:false,minZoom:8,maxZoom:18,zoomSnap:.25,zoomDelta:1,preferCanvas:true,zoomAnimation:!reduced.matches}).setView(city,11)
const viewport=$('.viewport')
const credits=L.control.attribution({prefix:false}).addTo(map)
credits.addAttribution('DANE · IDEAM')
L.control.scale({imperial:false,position:'bottomleft',maxWidth:74}).addTo(map)
const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',keepBuffer:1})
const municipal=L.layerGroup().addTo(map), points=L.layerGroup().addTo(map)
let limit,failedTiles=false,failedOutline=false,view='town',pointData=null
const note=()=>{$('#cartoNote').textContent=[failedTiles&&$('#tiles').checked?'Callejero sin conexión':'',!$('#tiles').checked?'Sin callejero':'',failedOutline?'Límite no disponible':''].filter(Boolean).join(' · ')}
tiles.on('tileerror',()=>{failedTiles=true;note()})
tiles.on('loading',()=>{failedTiles=false;note()})
tiles.addTo(map)
const pane=map.createPane('echo');pane.style.zIndex=360;pane.style.pointerEvents='none'
const outlines=map.createPane('outlines');outlines.style.zIndex=420;outlines.style.pointerEvents='none'
const origin=L.marker(city,{interactive:false,keyboard:false,icon:L.divIcon({className:'cityLabel',html:'Popayán',iconSize:[108,22],iconAnchor:[54,-12]})}).addTo(map)
map.on('zoomend',()=>{scene.classList.toggle('municipal',map.getZoom()<11.3);if(map.getZoom()>13.5)origin.remove();else origin.addTo(map)})
function choose(which){
 if(!scene.clientWidth)return
 view=which
 for(const id of ['city','town'])$('#'+id).setAttribute('aria-pressed',which===id)
 const small=scene.clientWidth<630
 const margin=small?23:60
 const bounds=which==='town'?(limit?.getBounds()||[[2.31,-76.79],[2.61,-76.38]]):[[2.418,-76.649],[2.49,-76.552]]
 map.fitBounds(bounds,{paddingTopLeft:[margin,viewport.clientHeight<300?42:68],paddingBottomRight:[margin,34],animate:false,maxZoom:which==='town'?12:14})
}
fetch('/popayan.geojson').then(r=>r.json()).then(g=>{
 limit=L.geoJSON(g,{pane:'outlines',interactive:false,style:{color:'#263969',weight:2,dashArray:'7 4',fillColor:'#617cd0',fillOpacity:.055}}).addTo(municipal)
 if(view==='town')choose('town')
}).catch(()=>{failedOutline=true;note()})
const sites=new Map()
// Separate touch targets in screen pixels. Keep the original Leaflet coordinates
// for every zoom level and draw a short leader back to each displaced anchor.
function layoutSites(){
 const items=Array.from(sites.values(),marker=>{
  const origin=map.latLngToLayerPoint(marker.getLatLng())
  return {marker,origin,pos:origin.clone()}
 })
 // The catalog contains five sites. Bound the relaxation even for coincident points.
 for(let pass=0;pass<12;pass++){
  let moved=false
  for(let i=0;i<items.length;i++)for(let j=0;j<i;j++){
   const a=items[i].pos,b=items[j].pos
   const axis=Math.abs(a.x-b.x)>Math.abs(a.y-b.y)?'x':'y'
   const d=a[axis]-b[axis]
   if(Math.abs(d)>=44)continue
   const shift=Math.ceil((44-Math.abs(d))/2)*(d<0?-1:1)
   a[axis]+=shift;b[axis]-=shift;moved=true
  }
  if(!moved)break
 }
 for(const {marker,origin,pos} of items){
  const el=marker.getElement()
  if(!el)continue
  const {x,y}=pos.subtract(origin)
  el.style.translate=x+'px '+y+'px'
  el.style.setProperty('--distance',Math.hypot(x,y)+'px')
  el.style.setProperty('--bearing',Math.atan2(-y,-x)+'rad')
  const tooltip=marker.getTooltip()
  const permanent=scene.clientWidth>660&&['0026015040','0026027200'].includes(el.dataset.station)
  if(tooltip&&tooltip.options.permanent!==permanent){
   const text=tooltip.getContent()
   marker.unbindTooltip().bindTooltip(text,{...tooltip.options,permanent})
  }
  const opts=marker.options.icon.options
  const changed=opts.popupAnchor[0]!==x||opts.popupAnchor[1]!==y
  opts.popupAnchor=opts.tooltipAnchor=[x,y]
  marker.getPopup().options.maxWidth=Math.min(300,Math.max(195,scene.clientWidth-88))
  marker.getPopup().options.autoPanPaddingBottomRight=[16,26]
  if(changed&&marker.isPopupOpen())marker.getPopup().update()
  if(changed&&marker.isTooltipOpen())marker.getTooltip().update()
 }
}
map.on('zoomend resize',layoutSites)
points.on('add',layoutSites)
// Restore the preset after Leaflet pans to fit a popup on a short screen.
map.on('popupclose',()=>{
 if(view&&viewport.clientHeight&&viewport.clientHeight<375)choose(view)
})
function stations(list){
 if(list===pointData)return
 pointData=list
 for(const [id,marker] of sites){
  if(!list?.some(p=>p.id===id)){points.removeLayer(marker);sites.delete(id)}
 }
 for(const p of list||[]){
  const air=p.id==='SKPP'
  const sensor=p.sensors.find(s=>s.sensorId===(air?'temp':'0240'))
  const v=reading(sensor),coverage=availability(p)
  const missing=!Number.isFinite(v.value)
  const stale=v.status==='STALE'
  const absent=air?'Sin datos de temperatura':'Sin datos de lluvia'
  let state=val(v.value,sensor.unit)
  if(missing)state=coverage.usable?absent:'Sin datos'
  if(v.status==='CONFLICT')state=names.CONFLICT
  const title=p.name+' · '+state+(stale?' · Desactualizado':'')
  const type='site'+(air?' air':'')+(missing?' unavailable':stale?' stale':'')
  let marker=sites.get(p.id)
  if(!marker){
   marker=L.marker([p.latitude,p.longitude],{icon:L.divIcon({className:'site',iconSize:[40,40]})})
   marker.on('add',()=>{
    const el=marker.getElement()
    el.dataset.station=p.id
    el.setAttribute('aria-label',marker.options.title)
   })
   sites.set(p.id,marker)
  }
  const label=(air?'Aeropuerto':esc(p.name))+(missing||stale?' · '+names[v.status]:'')
  const style=marker.options.icon.options
  const glyph='<span>'+icon(missing?'minus':air?'wind':'drop')+'</span>'
  if(marker.options.title!==title||style.className!==type){
   marker.options.title=title
   style.className=type
   style.html=glyph
   const el=marker.getElement()
   if(el){
    el.title=title
    el.setAttribute('aria-label',title)
    el.classList.toggle('unavailable',missing)
    el.classList.toggle('stale',stale&&!missing)
    el.innerHTML=glyph
   }
   if(marker.getTooltip())marker.setTooltipContent(label)
  }
  let detail=coverage.usable?coverage.label:'Consulta el historial de cada sensor.'
  if(!missing&&air)detail=stamp(v.observedAt)+' · '+(data.mode==='REPLAY'?'Archivo':names[v.status])+'<br>'+detail
  if(!missing&&!air)detail='Muestra de 10 min · Hora sin verificar<br>Marca '+esc(v.rawTime.slice(0,16).replace('T',' '))+'<br>'+detail
  const content='<b>'+esc(p.name)+'</b><p>'+esc(sensor.variable)+' · '+state+'</p><small class="station-info">'+detail+'</small><a class="detail" href="#estaciones/'+p.id+'/'+sensor.sensorId+'">Ver estación →</a>'
  if(!marker.getPopup()){
   marker.bindPopup(content,{autoPanPaddingTopLeft:[12,70],maxWidth:Math.min(300,Math.max(195,scene.clientWidth-88))})
   marker.bindTooltip(label,{direction:'top',offset:[0,-20],className:'siteLabel',permanent:false})
   marker.addTo(points)
  }else if(marker.getPopup().getContent()!==content){
   const focused=marker.isPopupOpen()&&document.activeElement.matches('.detail')
   marker.setPopupContent(content)
   if(focused)marker.getPopup().getElement().querySelector('.detail').focus({preventScroll:true})
  }
 }
 layoutSites()
}
window.addEventListener('weather',e=>{
 stations(e.detail.data?.stations)
 if(e.detail.isMap)requestAnimationFrame(()=>map.invalidateSize())
 else{pause();map.closePopup();expand(false);settings(false)}
})
if(data)stations(data.stations)
new ResizeObserver(()=>{
 if(!viewport.clientWidth)return
 map.invalidateSize({pan:false})
 if(view&&!map.getContainer().querySelector('.leaflet-popup'))choose(view)
}).observe(viewport)
map.on('dragstart',manual)
$('#map').addEventListener('wheel',manual,{passive:true})
function manual(){view=null;for(const s of ['city','town'])$('#'+s).setAttribute('aria-pressed','false')}
$('#plus').onclick=()=>{manual();map.zoomIn()}
$('#minus').onclick=()=>{manual();map.zoomOut()}
$('#center').onclick=()=>choose(view||'town')
$('#city').onclick=()=>choose('city')
$('#town').onclick=()=>choose('town')
function expand(open){
 scene.classList.toggle('expanded',open);document.body.classList.toggle('locked',open)
 $('#expand').setAttribute('aria-pressed',open)
 $('#expand').innerHTML=icon(open?'collapse':'expand')
 $('#expand').title=open?'Reducir mapa':'Ampliar mapa'
 $('#expand').setAttribute('aria-label',$('#expand').title)
 for(const el of [$('header'),$('#summary'),$('#notice'),$('.skip')])el.inert=open
}
$('#expand').onclick=()=>expand(!scene.classList.contains('expanded'))
function settings(open){
 $('#settings').hidden=!open
 $('#layers').setAttribute('aria-expanded',open)
 if(open){$('#settings').scrollTop=0;$('#close').focus({preventScroll:true})}
}
$('#layers').onclick=()=>settings($('#settings').hidden)
$('#close').onclick=()=>{settings(false);$('#layers').focus()}
document.addEventListener('keydown',e=>{
 if(e.key==='Tab'&&scene.classList.contains('expanded')){
  const focusable=Array.from(scene.querySelectorAll('a[href],button,input,select,[tabindex]'))
   .filter(el=>el.tabIndex>=0&&!el.disabled&&el.getClientRects().length)
  const first=focusable[0],last=focusable.at(-1)
  if(document.activeElement===(e.shiftKey?first:last)){e.preventDefault();(e.shiftKey?last:first).focus()}
 }
 if(e.key!=='Escape'||e.defaultPrevented)return
 if(!$('#settings').hidden)$('#close').click()
 else if(scene.classList.contains('expanded')){expand(false);$('#expand').focus()}
})
map.on('click',()=>settings(false))
for(const [id,layer] of Object.entries({boundary:municipal,markers:points,tiles})){
 $('#'+id).onchange=e=>{if(e.target.checked)layer.addTo(map);else layer.remove();note()}
}
$('#smooth').onchange=e=>{
 pane.classList.toggle('pixel',!e.target.checked)
 $('.urban-estimate')?.setAttribute('filter',e.target.checked?'url(#urban-smooth)':'none')
}
$('#opacity').oninput=e=>{$('output').textContent=e.target.value+'%';overlay?.setOpacity(e.target.value/100);$('.urban-estimate')?.setAttribute('opacity',e.target.value/100)}

const selector=$('#product'),slider=$('#seek'),play=$('#play'),warning=$('#radarError')
let current,sequence,overlay,index=0,pending=0,request=0,timer=0,playing=false,refreshing=false
const masks=map.createPane('occluded')
masks.style.zIndex=375
let shading,activeKey='',maskKey=''
// Qualitative colors, sampled low to high from the two packaged GIF legends.
// This is a visual reference. Never use these swatches to infer mm or dBZ.
const swatches={
 munchique:'00e3ed 00b7f0 0064f5 0027f5 005c9c 00e716 00e700 00c800 02a700 37a700 def000 f9e600 fec700 f9a700 fe7800 fe2700 f80600 e70303 d70205 c50018 e5009f d91bea a444cb 542d63',
 composite:'00e4ed 00b7f2 0068f4 0018f5 005c9d 00f601 00e700 01c700 06a700 43ad00 d5ea00 fce700 fec700 fda700 fe7800 fe2800 f90400 e70403 d70205 c50017 e801a7 e712f1 a544cc 543569'
}
const radarNames={munchique:'Munchique',composite:'Compuesto'}
// Estimate only on the client and only when explicitly enabled. The
// clipped SVG is never used as input to the estimator or image cache.
const urban=$('#urban'),urbanNote=$('#urbanNote')
const samples=new Map()
let calculation=0
function extract(img){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=65
 const ctx=canvas.getContext('2d')
 if(img.naturalWidth!==320||img.naturalHeight!==295)throw Error('dimensions')
 ctx.drawImage(img,118,123,65,65,0,0,65,65)
 return RadarEstimate.read(ctx.getImageData(0,0,65,65).data)
}
function sampleFrame(f){
 if(!samples.has(f.url)){
  const img=new Image()
  const result=new Promise((resolve,reject)=>{
   img.onload=()=>{try{resolve(extract(img))}catch(e){reject(e)}}
   img.onerror=reject
   img.src=f.url
  })
  samples.set(f.url,result)
  if(samples.size>8)samples.delete(samples.keys().next().value)
 }
 return samples.get(f.url)
}
function eligible(f){
 const m=f?.symbols
 return activeKey==='munchique'&&m?.size[0]===320&&m.size[1]===295&&
   m.city[0]===150.5&&m.city[1]===155.5&&m.city[2]===5.5
}
function drawMask(){
 const frame=sequence?.frames[index],m=frame?.symbols
 const show=overlay&&$('#showRadar').checked
 const enabled=show&&eligible(frame)
 urban.disabled=!enabled
 const estimate=enabled&&urban.checked
 const hatch=show&&$('#masks').checked&&m&&(m.city[2]||m.antenna[0])
 const key=hatch||estimate?JSON.stringify([activeKey,m,!!hatch,estimate?sequence.sha256:'',estimate?index:-1]):''
 if(key===maskKey)return
 const id=++calculation
 maskKey=key
 shading?.remove();shading=null
 $('#maskNote').hidden=!hatch
 $('#estimateFlag').hidden=true
 urbanNote.hidden=!estimate
 urbanNote.classList.remove('active')
 urbanNote.textContent=''
 if(!hatch&&!estimate)return
 const ns='http://www.w3.org/2000/svg'
 const element=(parent,tag,attributes)=>{
  const el=document.createElementNS(ns,tag)
  for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value)
  parent?.append(el);return el
 }
 const [w,h]=m.size
 const svg=element(null,'svg',{viewBox:'0 0 '+w+' '+h,preserveAspectRatio:'none','aria-hidden':'true'})
 const defs=element(svg,'defs',{})
 const pattern=element(defs,'pattern',{id:'marker-hatch',patternUnits:'userSpaceOnUse',width:4,height:4,patternTransform:'rotate(35)'})
 element(pattern,'rect',{width:4,height:4,fill:'#f2f5f8',opacity:.26})
 element(pattern,'path',{d:'M0 0V4',stroke:'#495e70','stroke-width':1.3,opacity:.55})
 const style={fill:'url(#marker-hatch)',stroke:'#536679','stroke-dasharray':'4 3','vector-effect':'non-scaling-stroke','stroke-width':1.25}
 const [cx,cy,r]=m.city
 if(r&&hatch)element(svg,'circle',{cx,cy,r,...style})
 if(hatch&&m.antenna[0])element(svg,'polygon',{points:m.antenna.join(' '),...style})
 shading=L.svgOverlay(svg,current.bounds,{pane:'occluded',interactive:false}).addTo(map)
 function adjustPattern(){
  const width=map.latLngToLayerPoint(current.bounds[1]).x-map.latLngToLayerPoint(current.bounds[0]).x
  pattern.setAttribute('patternTransform','rotate(35) scale('+2*w/Math.max(1,width)+')')
 }
 adjustPattern();map.on('zoomend',adjustPattern)
 shading.once('remove',()=>map.off('zoomend',adjustPattern))
 if(!estimate)return
 urbanNote.textContent='Calculando la estimación urbana…'
 const inputs=[sampleFrame(frame)]
 for(let j=index-1;j>=Math.max(0,index-2);j--){
  const f=sequence.frames[j]
  if(!eligible(f)||Date.parse(sequence.frames[j+1].observedAt)-Date.parse(f.observedAt)!==300000)break
  inputs.push(sampleFrame(f))
 }
 Promise.allSettled(inputs).then(results=>{
  if(id!==calculation)return
  const grids=[]
  for(const result of results){
   if(result.status!=='fulfilled')break
   grids.push(result.value)
  }
  if(!grids.length)throw Error('image')
  const cells=RadarEstimate.predict(grids)
  if(!cells.length){
   urbanNote.textContent='Sin señal suficiente para estimar el centro.'
   return
  }
  element(element(defs,'clipPath',{id:'urban-clip'}),'circle',{cx,cy,r})
  // Clip the blur back to the supported cells, then to the city symbol.
  const filter=element(defs,'filter',{id:'urban-smooth','color-interpolation-filters':'sRGB'})
  element(filter,'feGaussianBlur',{in:'SourceGraphic',stdDeviation:.42,result:'soft'})
  element(filter,'feComposite',{in:'soft',in2:'SourceAlpha',operator:'in'})
  const clipped=element(svg,'g',{'clip-path':'url(#urban-clip)'})
  const group=element(clipped,'g',{'class':'urban-estimate',opacity:Number($('#opacity').value)/100,
   filter:$('#smooth').checked?'url(#urban-smooth)':'none'})
  for(const {x,y,rank} of cells){
   const fill='#'+RadarEstimate.palette[rank-1].toString(16).padStart(6,'0')
   element(group,'rect',{x:cx+x-.5,y:cy+y-.5,width:1,height:1,fill,'shape-rendering':'crispEdges'})
  }
  // This boundary is mandatory even if the user hides symbol hatching.
  element(svg,'circle',{cx,cy,r,fill:'none',stroke:'#fff','stroke-width':3,'vector-effect':'non-scaling-stroke'})
  element(svg,'circle',{cx,cy,r,fill:'none',stroke:'#64418a','stroke-width':2,'stroke-dasharray':'5 3','vector-effect':'non-scaling-stroke'})
  urbanNote.classList.add('active')
  $('#estimateFlag').hidden=false
  const partial=cells.length<RadarEstimate.targets.length
  urbanNote.textContent=(partial?'Estimación parcial':'Estimación urbana')+' · '+(cells.some(c=>c.temporal)?'Entorno y movimiento':'Solo entorno')+' · Sin medición directa'
 }).catch(()=>{
  if(id===calculation)urbanNote.textContent='Estimación no disponible. Se conserva el radar original.'
 })
}
urban.onchange=drawMask

$('#masks').onchange=drawMask
function autoChoice(report){
 const preferred=report.preferred
 if(preferred&&report.products[preferred]?.sequence)return preferred
 return report.products.munchique.sequence?'munchique':report.products.composite.sequence?'composite':'munchique'
}
function pause(){
 playing=false;clearTimeout(timer)
 play.innerHTML=icon('play');play.setAttribute('aria-label','Reproducir')
}
function status(){
 const archive=window.radarReport?.mode==='REPLAY'
 $('.intensity').hidden=!overlay||!$('#showRadar').checked
 // A manifest alone does not mean the corresponding image has loaded.
 const t=overlay?sequence?.frames[index]?.observedAt:null
 const age=t?Math.floor((Date.parse(window.radarReport.checkedAt)+performance.now()-window.radarReport.loadedAt-Date.parse(t))/60000):null
 const label=!t?'Sin imagen':archive?'Archivo independiente · 29 dic 2026':stamp(t)+' · '+(age<0?'Comprobar reloj':(age>=30?'Antigua · ':'')+age+' min')
 const other=window.radarReport?.products.munchique
 const fallback=selector.value==='auto'&&activeKey==='composite'
 const hint=fallback?(other?.status==='STALE'?'Munchique antiguo':'Munchique sin imagen'):''
 const issue=fallback?other:current
 const problem=radarReason(issue?.cause)
 const backupProblem=fallback&&current?.cause?'Compuesto · '+radarReason(current.cause):''
 const retryTime=issue?.nextAttempt&&problem&&issue.failures?'Reintento '+hr.format(new Date(issue.nextAttempt)):''
 const old=t&&current?.cause?'Última secuencia conservada':''
 $('#state').classList.toggle('alert',Boolean(!t||window.radarOffline||problem||backupProblem||(!archive&&(age>=30||age<0))))
 $('#state').textContent=[label,hint,problem,retryTime,backupProblem,old,!$('#showRadar').checked?'Capa oculta':'',window.radarOffline?'Radar sin conexión':''].filter(Boolean).join(' · ')
}
function controls(){
 const n=sequence?.frames.length||0
 slider.disabled=play.disabled=!overlay||n<2||!$('#showRadar').checked
 $('#prev').disabled=slider.disabled||index<=0
 $('#next').disabled=slider.disabled||index>=n-1
 slider.value=index
}
function tick(){
 if(!playing)return
 if(index===sequence.frames.length-1){pause();return}
 timer=setTimeout(()=>show(index+1),750)
}
function show(i){
 const seq=sequence,f=seq?.frames[i]
 if(!f)return
 const id=++request;pending=i
 const img=new Image()
 img.onload=()=>{
  if(request!==id||seq!==sequence)return
  const next=L.imageOverlay(f.url,current.bounds,{pane:'echo',opacity:Number($('#opacity').value)/100,interactive:false})
  if($('#showRadar').checked)next.addTo(map)
  overlay?.remove();overlay=next;index=i
  const time=hr.format(new Date(f.observedAt))
  const gap=i?(Date.parse(f.observedAt)-Date.parse(seq.frames[i-1].observedAt))/60000:0
  $('#frameTime').textContent=time+' HLC'
  slider.setAttribute('aria-valuetext',time+' · '+(i+1)+' de '+seq.frames.length)
  slider.style.setProperty('--position',100*i/Math.max(1,seq.frames.length-1)+'%')
  warning.textContent=gap>5?'Salto de '+gap+' min entre imágenes.':f.pixels===0?'Sin ecos identificables. Esto no confirma tiempo seco.':''
  drawMask();controls();status();tick()
 }
 img.onerror=()=>{
  if(id!==request)return
  pause();pending=index;controls();if(!overlay){
   slider.disabled=play.disabled=$('#prev').disabled=$('#next').disabled=true
   status()
  }
  warning.textContent=overlay?'Error de imagen. Se conserva el fotograma anterior.':'No se pudo cargar la imagen.'
 }
 img.src=f.url
}
function switchProduct(){
 const report=window.radarReport
 if(!report)return
 const automatic=autoChoice(report)
 selector.options[0].textContent=report.products[automatic].sequence?'Auto · '+radarNames[automatic]:'Automático'
 const selected=selector.value==='auto'?automatic:selector.value
 const p=report.products[selected]
 if(!p)return
 activeKey=selected
 if(overlay&&current?.source===p.source&&sequence&&p.sequence&&p.sequence.sha256!==sequence.sha256){
  pause()
  const candidate=new Image(),id=++request
  candidate.onload=()=>{if(id===request)commit(p)}
  candidate.onerror=()=>{if(id===request)warning.textContent='Error de imagen. Se mantiene la secuencia anterior.'}
  candidate.src=p.sequence.frames.at(-1).url
  return
 }
 commit(p)
}
function commit(p){
 const old=current;current=p
 $('.ramp').style.background='linear-gradient(90deg,#'+swatches[activeKey].split(' ').join(',#')+')'
 if(sequence&&p.sequence?.sha256===sequence.sha256&&overlay&&old?.source===p.source){status();return}
 request++;pause();overlay?.remove();overlay=null;index=pending=0;sequence=p.sequence;drawMask()
 warning.textContent='';$('#frameTime').textContent='—'
 slider.removeAttribute('aria-valuetext');slider.style.setProperty('--position','0%')
 $('#original').hidden=!sequence;$('#original').removeAttribute('href')
 $('#ticks').replaceChildren();controls();status();slider.disabled=play.disabled=$('#prev').disabled=$('#next').disabled=true
 if(!sequence){
  if(p.cause!=='LOADING'){
   const pendingBackup=window.radarReport.products.composite.cause==='LOADING'
   warning.textContent=selector.value==='auto'?(pendingBackup?'Consultando el compuesto…':'Ningún radar tiene imágenes disponibles.'):window.radarReport.preferred?'Selecciona Automático para ver el radar disponible.':'Producto sin imágenes.'
  }
  return
 }
 $('#original').href=sequence.original
 const frames=sequence.frames,n=frames.length
 slider.max=Math.max(1,n-1)
 const positions=[...new Set([0,Math.floor(n/2),n-1])]
 $('#ticks').innerHTML=positions.map(i=>'<span>'+hr.format(new Date(frames[i].observedAt))+'</span>').join('')
 show(n-1)
}
play.onclick=()=>{
 if(playing){pause();return}
 playing=true;play.innerHTML=icon('pause');play.setAttribute('aria-label','Pausar')
 show(index===sequence.frames.length-1?0:index+1)
}
$('#prev').onclick=()=>{pause();show(Math.max(0,pending-1))}
$('#next').onclick=()=>{pause();show(Math.min(sequence.frames.length-1,pending+1))}
slider.oninput=()=>{pause();show(Number(slider.value))}
selector.onchange=switchProduct
$('#showRadar').onchange=e=>{
 pause()
 if(e.target.checked)overlay?.addTo(map);else overlay?.remove()
 drawMask()
 status();controls()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else update()})
let retry
async function update(){
 if(refreshing)return
 if(playing||document.hidden){clearTimeout(retry);retry=setTimeout(update,5000);return}
 clearTimeout(retry);refreshing=true
 try{
  const report=await get('radar')
  if(!report.products?.munchique||!report.products?.composite)throw Error()
  report.loadedAt=performance.now();window.radarReport=report;window.radarOffline=false;switchProduct()
  if(location.hash==='#fuentes')render()
  const products=Object.values(report.products)
  if(products.some(p=>p.cause==='LOADING'))retry=setTimeout(update,2000)
  else if(report.mode==='LIVE'){
   const due=products.filter(p=>p.nextAttempt).map(p=>Date.parse(p.nextAttempt)-Date.parse(report.checkedAt))
   retry=setTimeout(update,Math.max(6000,Math.min(60000,Math.min(...due)+4500)))
  }
 }catch{
  retry=setTimeout(update,20000);window.radarOffline=true;status()
  if(!sequence)warning.textContent='Radar sin conexión. El mapa sigue disponible.'
  if(location.hash==='#fuentes')render()
 }finally{refreshing=false}
}
window.addEventListener('radarupdate',update)
setInterval(()=>{if(!document.hidden&&window.radarReport?.mode==='LIVE')status()},30000)
choose('town');update()
})()
