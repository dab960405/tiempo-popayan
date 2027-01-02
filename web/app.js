'use strict'
const $=s=>document.querySelector(s)
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const options={timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}
const fmt=new Intl.DateTimeFormat('es-CO',{...options,day:'numeric',month:'short'})
const hr=new Intl.DateTimeFormat('es-CO',options)
const full=new Intl.DateTimeFormat('es-CO',{...options,year:'numeric',day:'numeric',month:'long'})
const stamp=t=>t?fmt.format(new Date(t)):'—'
const number=new Intl.NumberFormat('es-CO',{maximumFractionDigits:3})
const val=(v,u='')=>v==null?'—':number.format(v)+(u?' '+esc(u):'')
const names={FRESH:'Reciente',STALE:'Desactualizado',EXPIRED:'Vencido',UNVERIFIED_TIME:'Hora sin verificar',
  NO_DATA:'Sin datos',ERROR:'Error de consulta',NOT_CHECKED:'Sin consultar',DEGRADED:'Parcial',OK:'Correcto',CONFLICT:'En conflicto'}
function badge(s) {
  const tone=['FRESH','OK'].includes(s)?'green':['NO_DATA','NOT_CHECKED'].includes(s)?'gray':['ERROR','CONFLICT'].includes(s)?'red':'amber'
  return '<span class="pill" data-tone="'+tone+'">'+esc(s==='FRESH'&&data?.mode==='REPLAY'?'Archivo':names[s]??s)+'</span>'
}
function icon(id){
  const path={
    pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    drop:'M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13ZM9 15q0 3 3 3',
    time:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2'
  }
  return '<span class="symbol"><svg width="20" height="20" viewBox="0 0 24 24" fill="'+(['play','next','prev'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(path[id]||paths[id])+'"/></svg></span>'
}
const stat=(k,v)=>'<div><small>'+k+'</small><b>'+v+'</b></div>'
function table(head,rows) {
  return '<div class="scroller" tabindex="0" role="region" aria-label="Tabla de datos"><table><thead><tr>'+head.map(x=>'<th scope="col">'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
let data,lastSummary,horizon=12, range=24, version=0
async function get(path){
  const res=await fetch('/api/v1/'+path,{signal:AbortSignal.timeout(8000),headers:path==='overview'?{'X-Popayan-Sky':'1'}:{}})
  if(!res.ok) throw Error()
  return res.json()
}
function chart(rows){
  const temps=rows.map(h=>h.temperature).filter(Number.isFinite)
  const low=Math.min(...temps), high=Math.max(...temps)
  const maxRain=Math.max(.1,...rows.map(h=>h.precipitation??0))
  const w=Math.max(rows.length*64,320), dx=w/rows.length
  const parts=[]
  let last
  for(const y of [54,104,165]) parts.push('<path d="M0 '+y+'H'+w+'" stroke="#dce8e7" stroke-dasharray="4 4"/>')
  rows.forEach((r,i)=>{
    const x=(i+.5)*dx,t=r.temperature,mm=r.precipitation
    const y=37+(high-t)*58/Math.max(1,high-low)
    const label=(at,text,cls='')=>'<text text-anchor="middle" x="'+x+'" y="'+at+'" class="'+cls+'">'+text+'</text>'
    if(t!=null){
      if(last) parts.push('<path d="M'+last+'L'+x+' '+y+'" fill="none" stroke="#354fce" stroke-width="2.7"/>')
      parts.push('<circle cx="'+x+'" cy="'+y+'" r="3.7" fill="#354fce" stroke="white" stroke-width="1.5"/>')
      last=x+' '+y
    }else last=null
    parts.push(label(t==null?25:y-12,val(t)+(t==null?'':'°'),'v'))
    const height=mm?Math.max(2,48*mm/maxRain):0
    parts.push('<rect x="'+(x-10)+'" y="'+(165-height)+'" width="20" height="'+height+'" rx="3" fill="#66bad7"/>')
    if(!i||hr.format(new Date(r.validAt))==='00:00'){
      const date=new Intl.DateTimeFormat('es-CO',{day:'numeric',month:'short',timeZone:'America/Bogota'})
      parts.push(label(250,date.format(new Date(r.validAt)).replace(' de ',' '),'day'))
    }
    parts.push(label(182,val(mm),'mm'),label(205,val(r.probability,'%'),'chance'),label(230,hr.format(new Date(r.validAt))))
  })
  return '<div class="chart" tabindex="0" role="region" aria-label="Gráfica por hora, desplázate para ver más"><svg aria-label="Temperatura, precipitación y probabilidad de lluvia estimadas. Valores disponibles en la tabla." role="img" viewBox="0 0 '+w+' 264" width="'+w+'" height="264">'+parts.join('')+'</svg></div>'
}
function forecast(f){
  const rows=f.hours.slice(0,horizon)
  const tabs=[12,24,48].map(h=>'<button data-period="'+h+'" aria-pressed="'+(horizon===h)+'">'+h+' h</button>').join('')
  const title='<div class="flex"><div class="row">'+icon('trend')+'<h2>Temperatura y lluvia</h2></div><div class="tabs">'+tabs+'</div></div>'+
    '<p class="sub"><a href="https://open-meteo.com/">Open-Meteo</a> · Modelo para Popayán · '+badge(f.status)+'</p>'
  const detail='<p class="note">Recibido el '+stamp(f.receivedAt)+' · '+rows.length+' horas disponibles en esta vista. Los milímetros indican la cantidad prevista y el porcentaje indica la probabilidad de lluvia. Ambos se refieren a la hora anterior a cada marca.</p>'
  const temperatures=rows.map(h=>h.temperature).filter(Number.isFinite)
  const chances=rows.map(h=>h.probability).filter(Number.isFinite)
  const overview='<div class="outlook">'+
   stat('Mínima prevista',temperatures.length?val(Math.min(...temperatures),'°C'):'—')+
   stat('Máxima prevista',temperatures.length?val(Math.max(...temperatures),'°C'):'—')+
   stat('Mayor prob. de lluvia',chances.length?val(Math.max(...chances),'%'):'—')+'</div>'
  const body=rows.length?overview+'<div class="legend"><span>Temperatura (°C)</span><span>Precipitación (mm)</span><span>Probabilidad (%)</span></div>'+chart(rows)+detail+
    '<details><summary>Ver tabla y probabilidad de precipitación</summary>'+
    table(['Hora de validez','Temperatura','Precipitación','Probabilidad'],rows.map(h=>[stamp(h.validAt),val(h.temperature,'°C'),val(h.precipitation,'mm'),val(h.probability,'%')]))+
    '<p class="note">Punto solicitado 2,45 / −76,61 · Celda devuelta '+esc(f.grid?.latitude??'—')+' / '+esc(f.grid?.longitude??'—')+' · Hora de emisión desconocida.</p></details>':
    '<p class="empty">No hay horas de pronóstico vigentes.</p>'
  return '<section class="card model">'+title+body+'</section>'
}
function sources(){
  return '<p class="scope">'+icon('info')+'Las estaciones aportan observaciones puntuales. El pronóstico procede de un modelo. MeteoPubenza no ofrece alertas meteorológicas.</p>'+data.sources.map(s=>'<section class="card source"><div class="flex"><h2><a href="'+esc(s.url)+'">'+esc(s.name)+' ↗</a></h2>'+badge(s.status)+'</div>'+
    '<p class="sub">'+esc(s.note)+'</p><div class="stats">'+stat('Último intento',stamp(s.attemptAt))+stat('Última respuesta válida',stamp(s.lastSuccess))+
    stat('Último lote con datos',stamp(s.lastData))+stat('Próximo intento',stamp(s.nextAttempt))+'</div>'+
    '<details><summary>Detalles de la consulta</summary><p class="note">Intervalo de consulta '+s.intervalMinutes+' min · '+(s.freshMinutes?'Frescura máxima '+s.freshMinutes+' min':'Sin cálculo de antigüedad')+
    ' · Aceptados '+val(s.accepted)+' · Rechazados o incompletos '+val(s.rejected)+' · Conflictos '+val(s.conflicts)+(s.cause?' · '+esc(s.cause):'')+'</p></details></section>').join('')+
    '<p class="note">Los estados describen el último intento de consulta. Una fuente puede fallar y conservar lecturas válidas. Datos de Open-Meteo bajo <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>'
}

// Zero is a usable measurement. A conflict has no usable value, but is
// distinct from a station for which we have never received a record.
const reading=s=>s.latest||s.sample
function availability(p){
 const total=p.sensors.length
 const usable=p.sensors.filter(s=>Number.isFinite(reading(s).value)).length
 const conflict=p.sensors.some(s=>reading(s).status==='CONFLICT')
 const label=usable?usable+' de '+total+' sensores con datos':conflict?'Datos en conflicto':'Sin datos'
 return {usable,label}
}
function explore(id,key,token){
  const p=data.stations.find(x=>x.id===id)||data.stations[0]
  const sensor=p.sensors.find(x=>x.sensorId===key)||p.sensors.find(x=>x.sensorId==='0240')||p.sensors[0]
  const ground=p.sourceId==='ideam'
  const list=data.stations.map(x=>'<a class="station" href="#estaciones/'+x.id+'" '+(p===x?'aria-current="true"':'')+'>'+icon(x.id==='SKPP'?'wind':'drop')+'<b>'+esc(x.name)+'</b><small>'+x.id+' · '+(x.sourceId==='ideam'?'IDEAM':'METAR')+'</small><small class="coverage">'+availability(x).label+'</small></a>').join('')
  const select=(value,label,selected)=>'<option value="'+value+'" '+(selected?'selected':'')+'>'+esc(label)+'</option>'
  const menu=p.sensors.map(s=>{
   const status=reading(s).status
   const suffix=s!==sensor&&['NO_DATA','CONFLICT','STALE'].includes(status)?' · '+names[status]:''
   return select(s.sensorId,s.variable+' · '+s.sensorId+suffix,s===sensor)
  }).join('')
  const hours=[24,48,168].map(h=>select(h,h+' horas',h===range)).join('')
  const value=sensor.latest||sensor.sample
  const base='<div class="grid explore"><aside class="card">'+list+'</aside><section class="card"><h2>'+esc(p.name)+'</h2>'+
    '<p class="sub">'+p.id+' · '+p.latitude+', '+p.longitude+' · '+(ground?'IDEAM':'NOAA / AWC')+'</p>'+
    '<div class="actions"><label>Sensor<select id="sensor">'+menu+'</select></label><label>Ventana<select id="range">'+hours+'</select></label></div>'+
    '<div class="row reading"><h2>'+(value.status==='NO_DATA'?'Lectura no disponible':(ground?'Muestra recibida':'Última lectura')+' · '+val(value.value,sensor.unit))+'</h2>'+badge(value.status)+'</div>'+
    (ground&&value.rawTime?'<p class="warn">Hora de observación sin verificar. La ventana filtra por primera recepción. Las marcas originales no indican antigüedad ni confirman el orden de medición.</p>':'')+
    '<p class="note">Se muestran únicamente los registros disponibles. El guion indica ausencia de valor utilizable.</p><div id="history" aria-live="polite">Consultando registros…</div></section></div>'
  get('stations/'+p.id+'/observations?sensorId='+sensor.sensorId+'&hours='+range).then(result=>{
    if(token!==version) return
    const rows=result.readings.map(r=>[ground?esc(r.rawTime):stamp(r.observedAt),val(r.value,sensor.unit),badge(r.status),stamp(r.receivedAt),stamp(r.lastSeen)])
    $('#history').innerHTML=rows.length?'<p class="note">'+rows.length+' registros'+(result.truncated?' · Vista limitada':'')+'</p>'+
      table([ground?'Marca original':'Observación','Valor','Estado','Primera recepción','Última recepción'],rows):'<p class="empty">Sin registros para esta ventana.</p>'
  }).catch(()=>{if(token===version) $('#history').textContent='Error al consultar la serie. Intenta actualizar.'})
  return base
}
const paths={
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
 moon:'M21 14A9.5 9.5 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z',
 bolt:'M14 2 4 14h7l-1 8 10-13h-7Z',
 fog:'M3 7h11m3 0h4M2 12h5m3 0h12M3 17h12m3 0h3',
 partial:'M4 12a5 5 0 0 1 9-4M8 1v2M2 4l1 1M1 9h1m11-5 1-1M8 21a4 4 0 1 1 1-8 5 5 0 0 1 10 1 3.5 3.5 0 0 1 0 7Z',
 gauge:'M3 18a10 10 0 1 1 18 0M12 14l5-6M5 12h1m6-7v2m6 5h1M10 15a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
 rain:'M6 14H5a4 4 0 0 1 0-8 7 7 0 0 1 13 1 3.5 3.5 0 0 1 0 7h-1M7 17l-1 3m6-4-1 5m6-4-1 3',
 trend:'M3 18V5m0 13h18M6 13l4-5 5 3 6-7',

 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
 cloud:'M7 18a5 5 0 1 1 .8-10A7 7 0 0 1 21 11a4 4 0 0 1-2 7Z',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
 radar:'M22 12A10 10 0 1 1 12 2M18 12a6 6 0 1 1-6-6M12 12l8-8M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
 expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
 collapse:'M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5',
 center:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4M2 12h4M12 18v4M18 12h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 close:'M6 6l12 12M6 18 18 6',plus:'M4 12h16M12 4v16',minus:'M4 12h16',
 play:'M7 4v16l13-8z',pause:'M8 5v14M16 5v14',prev:'M6 6v12M18 5l-9 7 9 7z',next:'M18 6v12M6 5l9 7-9 7z',
 arrow:'M4 12h16M14 6l6 6-6 6',chev:'M9 6l6 6-6 6',
 wind:'M3 8h10a3 3 0 1 0-3-3M3 12h16a2 2 0 1 0-2-2M3 16h10a3 3 0 1 1-3 3',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5M12 7v.5'
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
// Draw only contiguous hourly samples. Leave holes where the model has no value.
function trend(hours){
 const values=hours.map(h=>h.temperature).filter(Number.isFinite)
 if(!values.length)return ''
 const low=Math.min(...values),span=Math.max(1,Math.max(...values)-low)
 const dx=100/hours.length
 const parts=[]
 let prev
 hours.forEach(({temperature:t,validAt},i)=>{
  if(!Number.isFinite(t)){prev=null;return}
  const x=(i+.5)*dx,y=31-23*(t-low)/span
  if(prev&&Date.parse(validAt)-prev.time===3600000){
   parts.push('<path d="M'+prev.x+' '+prev.y+'L'+x+' '+y+'V42H'+prev.x+'Z" fill="url(#fade)"/>'+
    '<path d="M'+prev.x+' '+prev.y+'L'+x+' '+y+'" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>')
  }
  prev={x,y,time:Date.parse(validAt)}
  parts.push('<path d="M'+x+' '+y+'h.001" stroke="currentColor" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>')
 })
 return '<svg aria-hidden="true" class="trend" viewBox="0 0 100 42" preserveAspectRatio="none"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#4d74fa" stop-opacity=".24"/><stop offset="1" stop-color="#4d74fa" stop-opacity="0"/></linearGradient></defs>'+parts.join('')+'</svg>'
}
function summary(){
 const p=data.stations.find(x=>x.id==='SKPP'),f=data.forecast
 const sensors=p?.sensors||[]
 const rest=sensors.filter(s=>s.sensorId!=='temp')
 const t=sensors.find(s=>s.sensorId==='temp')?.latest||{status:'NO_DATA'}
 const airport='<section class="weather" aria-label="Observación del aeropuerto"><div class="eyebrow">'+icon('pin')+' Popayán, Cauca</div>'+
 '<div class="temperature"><div class="temp">'+val(t.value)+'<sup>°C</sup></div><span class="condition" hidden></span></div><div class="when">'+badge(t.status)+' <span>'+stamp(t.observedAt)+'</span>'+'</div>'+
 '<a href="#estaciones/SKPP">Aeropuerto G. León Valencia · SKPP '+icon('chev')+'</a></section>'
 const metrics='<div class="metrics">'+rest.map(x=>{
  const label=esc(x.variable.replace('Punto de rocío','Rocío').replace('Ajuste altimétrico','Altímetro'))
  const value=val(x.latest.value,x.unit)
  const extra=x.latest.observedAt!==t.observedAt||x.latest.status!==t.status?'<small>'+badge(x.latest.status)+' '+stamp(x.latest.observedAt)+'</small>':''
  return stat(icon(({dewp:'drop',wspd:'wind',altim:'gauge'})[x.sensorId]||'info')+label,value+extra)
 }).join('')+'</div>'
 const title=(href,name)=>'<a class="row more" href="#'+href+'"><h2>'+name+'</h2>'+icon('arrow')+'</a>'
 const hours=f.hours.slice(0,5)
 const preview='<section class="card upcoming">'+title('pronostico','Próximas horas')+'<p class="muted">Pronóstico · Open-Meteo '+badge(f.status)+'</p>'+
 (hours.length?'<div class="hours" style="--count:'+hours.length+'">'+hours.map(h=>'<div><small>'+hr.format(new Date(h.validAt))+'</small><b>'+val(h.temperature)+(h.temperature==null?'':'°')+'</b><span aria-label="Probabilidad de lluvia">'+icon('drop')+val(h.probability)+(h.probability==null?'':'%')+'</span></div>').join('')+trend(hours)+'</div><small>Probabilidad de lluvia en la hora previa</small>':'<p class="empty">Sin horas vigentes.</p>')+'</section>'
 const rain='<section class="card rainfall">'+title('estaciones','Lluvia por estación')+'<p class="muted">IDEAM · Acumulado en 10 min</p><p class="caution">'+icon('info')+' Hora de observación sin verificar</p>'+
 data.stations.filter(p=>p.sourceId==='ideam').map(p=>{
 const v=p.sensors.find(s=>s.sensorId==='0240').sample
 const text=v.rawTime?'Marca '+esc(v.rawTime.slice(0,16).replace('T',' '))+' · Recibida '+stamp(v.receivedAt):'Sin datos de lluvia'
 return '<a class="rain" href="#estaciones/'+p.id+'/0240">'+icon('drop')+'<div><b>'+esc(p.name)+'</b><small>'+text+'</small></div><strong>'+(v.status==='CONFLICT'?'Conflicto':val(v.value,'mm'))+'</strong>'+icon('chev')+'</a>'
 }).join('')+'<small>Estas muestras no confirman lluvia actual.</small></section>'
 return '<section class="card climate">'+airport+metrics+'</section>'+preview+rain
}
function render(automatic=false){
 let [section,id,key]=location.hash.slice(1).split('/')
 if(section==='resumen'||!['mapa','pronostico','estaciones','fuentes'].includes(section))section='mapa'
 const isMap=section==='mapa'
 $('#dashboard').hidden=!isMap
 $('#page').hidden=isMap
 document.querySelectorAll('nav a').forEach(a=>{
  if(a.hash==='#'+section)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 })
 
 const token=++version
 const detailKey=el=>el.parentElement.querySelector('h2').textContent+'|'+el.querySelector('summary').textContent
 const openSources=[...document.querySelectorAll('.source details[open]')].map(detailKey)
 const sourceFocused=document.activeElement.closest('.source summary')?.closest('details')
 const focusedKey=sourceFocused&&detailKey(sourceFocused)
 if(data){
  if(isMap&&data!==lastSummary){
   // Preserve the active scene and keyboard focus across data refreshes.
   const panel=$('#summary')
   const view=document.createElement('template')
   view.innerHTML=summary()
   const current=panel.querySelector('.weather')
   if(current){
    const fresh=view.content.querySelector('.weather')
    for(const key of ['.temp','.when'])current.querySelector(key).innerHTML=fresh.querySelector(key).innerHTML
    const card=panel.querySelector('.climate')
    card.querySelector('.metrics').replaceWith(view.content.querySelector('.metrics'))
    view.content.querySelector('.climate').remove()
    // Leave forecast and station links intact if one has keyboard focus.
    if(!automatic||!panel.querySelector('.upcoming :focus,.rainfall :focus')){
     while(card.nextSibling)card.nextSibling.remove()
     panel.append(view.content)
    }
   }else panel.replaceChildren(view.content)
   lastSummary=data
  }
  if(!isMap){
   const page=$('#page')
   const title={pronostico:'Pronóstico por hora',estaciones:'Estaciones',fuentes:'Fuentes y metodología'}[section]
   page.innerHTML='<div class="heading"><div><a href="#mapa">← Volver al mapa</a><h1>'+title+'</h1></div><p class="muted">'+(data.mode==='REPLAY'?'Archivo · ':'')+full.format(new Date(data.asOf))+' · Colombia</p></div>'+
    (section==='pronostico'?forecast(data.forecast):section==='estaciones'?explore(id,key,token):sources()+radarSources())
   for(const b of document.querySelectorAll('[data-period]')) b.onclick=()=>{
    horizon=Number(b.dataset.period);render();document.querySelector('[data-period][aria-pressed=true]').focus({preventScroll:true})
   }
   if($('#sensor')){
    // Keep the selected station visible in the horizontal mobile list.
    const active=$('.station[aria-current="true"]')
    if(active){
     const strip=active.parentElement
     if(strip.scrollWidth>strip.clientWidth){
      strip.scrollLeft=active.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-active.offsetWidth)/2
     }
    }
    $('#sensor').onchange=e=>{location.hash='estaciones/'+(data.stations.find(p=>p.id===id)||data.stations[0]).id+'/'+e.target.value}
    $('#range').onchange=e=>{range=Number(e.target.value);render();$('#range').focus({preventScroll:true})}
   }
  }
 }else{
  const message='Datos de estaciones y pronóstico no disponibles.'
  $('#page').innerHTML=section==='fuentes'?
   '<div class="heading"><div><a href="#mapa">← Volver al mapa</a><h1>Fuentes y metodología</h1></div></div><p class="note">'+message+'</p>'+radarSources():
   '<p class="card">'+message+'</p>'
 }
 if(section==='fuentes'){
  for(const el of document.querySelectorAll('.source details')){
   const summary=el.querySelector('summary')
   const key=detailKey(el)
   el.open=openSources.includes(key)
   if(focusedKey===key)summary.focus({preventScroll:true})
  }
 }
 window.dispatchEvent(new CustomEvent('weather',{detail:{data,isMap}}))
}
function radarReason(code){
 const reason={
  LOADING:'Procesando imágenes…',DISABLED:'Descargas desactivadas',CACHE:'Sin copia en disco',RESTORED:'Copia local',ARCHIVE:'Archivo no disponible',
  TIMEOUT:'Se agotó el tiempo de espera',NETWORK:'No se pudo conectar',RADAR_MIME:'El servidor devolvió otro tipo de archivo',
  RADAR_LENGTH:'Descarga incompleta',RADAR_SIZE:'Imagen mayor de 12 MiB',RADAR_READ:'Se interrumpió la descarga',
  GIF_TRUNCATED:'GIF incompleto',GIF_SIGNATURE:'Sin cabecera GIF válida',GIF_DIMENSIONS:'Dimensiones inesperadas',
  GIF_FRAME:'Fotograma inválido',GIF_DECODE:'Error al leer un fotograma',GIF_DISPOSAL:'Animación incompatible',
  GIF_LIMIT:'Secuencia demasiado grande',GIF_TRAILER:'Cierre de GIF inválido',RADAR_FORMAT:'Estructura GIF inválida',
  RADAR_TIME:'Hora rechazada',RADAR_GRID:'Cuadrícula o paleta no reconocida',RADAR_TITLE:'Título no reconocido'
 }
 if(!code)return ''
 if(/^HTTP_\d{3}$/.test(code))return 'El proveedor respondió HTTP '+code.slice(5)
 return reason[code]||'Error de actualización'
}
function radarDiagnostics(p){
 const v=p.transfer
 const line=[radarReason(p.cause)||'Sin incidencias',p.cause,p.failures?'Fallos consecutivos '+p.failures:'',
 v?.httpStatus?'HTTP '+v.httpStatus:'',v?.mediaType,
 v?.httpStatus===200?number.format(v.receivedBytes)+' bytes leídos'+(v.expectedBytes>0?' de '+number.format(v.expectedBytes):''):''].filter(Boolean)
 return esc(line.join(' · '))+(p.nextAttempt?'<br>Próximo intento previsto '+stamp(p.nextAttempt):'')
}
function radarSources(){
 const products=window.radarReport?.products
 return '<section class="card source radar-source"><h2>Radar experimental · IDEAM</h2>'+
 (window.radarOffline?'<p class="warn">No se pudo actualizar el radar.'+(products?' Se muestra el último informe recibido.':'')+'</p>':'')+
 '<p>Los ecos son colores extraídos de los GIF originales y ubicados aproximadamente con la cuadrícula. Rótulos y símbolos ocultan parte de la imagen. La transparencia no confirma tiempo seco. No indica milímetros, intensidad por calle ni seguridad para viajar. El suavizado no añade mediciones.</p><details><summary>¿Cómo se estima el eco en el centro?</summary><p> En Capas puedes activar una aproximación dentro del círculo de Munchique. Se usan los colores del borde y, cuando hay movimiento reconocible, hasta dos imágenes previas a intervalos de cinco minutos. El contorno discontinuo delimita la estimación. Los puntos sin apoyo quedan sin estimar. No equivale a una observación ni permite deducir lluvia por calle o tomar decisiones de seguridad. El GIF original permanece disponible.</p></details>'+
 (products?Object.entries(products).map(([key,p])=>'<p><a href="'+esc(p.source)+'">'+(key==='composite'?'Compuesto nacional':'Cerro Munchique')+' ↗</a> · '+esc(p.status==='ARCHIVE'?'Archivo':names[p.status]||p.status)+' · '+radarDiagnostics(p)+'<br>Última imagen '+stamp(p.sequence?.frames.at(-1).observedAt)+' · Recepción '+stamp(p.sequence?.receivedAt)+' · Procesada '+stamp(p.sequence?.processedAt)+' · Intento '+stamp(p.attemptAt)+' · Intervalo en vivo '+p.intervalMinutes+' min</p>').join(''):'<p>Información del radar no disponible.</p>')+
 '<details><summary>Selección automática, horarios y cartografía</summary><p>El modo automático prioriza Munchique si está reciente. Si solo hay secuencias antiguas se muestra la menos antigua con advertencia. La trama identifica símbolos de la imagen que tapan la señal. No indica precipitación. Una imagen de 30 min o más se marca antigua. Cada salto representa el intervalo indicado por el IDEAM. La animación recorre observaciones, sin predecir su evolución. El archivo de radar del 29 dic 2026 es independiente de las estaciones del 28 dic.</p>'+
 '<h2>Cartografía</h2><p>Límite municipal de Popayán, DANE (19001). Callejero © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap y colaboradores</a>, ODbL. <a href="/vendor/LEAFLET-LICENSE.txt">Leaflet</a>. No se han delimitado comunas ni barrios.</p><p>Horas locales de Colombia (UTC−5), salvo las marcas originales de IDEAM. El guion indica ausencia de un valor utilizable. <a href="/openapi.json">Contrato de la API</a>.</p></details></section>'
}
async function refresh(automatic=false){
 if($('#refresh').disabled)return
 $('#refresh').disabled=true
 $('#summary').setAttribute('aria-busy','true')
 try{
  const next=await get('overview')
  if(!next.stations?.length||!next.forecast||!next.sources)throw Error()
  data=next
  const issues=data.sources.filter(s=>s.status!=='OK')
  const history=data.mode==='REPLAY'?'<span>'+icon('time')+' Histórico</span>':''
  $('#notice').innerHTML=history+(issues.length?'<a href="#fuentes">Consultas pendientes o parciales · '+issues.map(s=>esc(s.id.toUpperCase())).join(', ')+' →</a>':'')
 }catch{
  data=lastSummary=null
  $('#notice').textContent='No se pudieron consultar las estaciones y el pronóstico. Pulsa Actualizar para reintentar.'
  $('#summary').innerHTML='<p class="card">Estaciones y pronóstico no disponibles. El radar se consulta por separado.</p>'
 }finally{$('#refresh').disabled=false;$('#summary').removeAttribute('aria-busy')}
 // Update the header without replacing the table or moving keyboard focus.
 if(automatic&&data&&!$('#page').hidden&&$('#page').querySelector('#sensor,.model details[open],.chart:focus')){
  window.dispatchEvent(new CustomEvent('weather',{detail:{data,isMap:false}}))
  return
 }
 render(automatic)
}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);if(!$('#page').hidden)$('#main').focus({preventScroll:true})})
$('#refresh').onclick=()=>{refresh();window.dispatchEvent(new Event('radarupdate'))}
refresh()
setInterval(()=>{
 if(!document.hidden&&data?.mode!=='REPLAY')refresh(true)
},60000)
setTimeout(()=>{if(data?.sources.some(x=>x.status==='NOT_CHECKED'))refresh()},5000)
