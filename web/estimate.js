'use strict'
// Operates on the 65x65 neighbourhood of a confirmed Munchique marker.
// The inputs are always measured frames, never earlier reconstructions.
const RadarEstimate=(()=>{
 const width=65, center=32, radius=5.5
 const index=(x,y)=>(center+y)*width+center+x
 const inside=(x,y)=>x*x+y*y<=radius*radius
 // Low to high color order sampled from the validated Munchique GIF legend.
 // Ranks preserve an ordering only. They do not encode dBZ or mm of rain.
 const palette='00e3ed 00d8ee 00cfef 00c8f0 00b7f0 00a7f0 0091f5 0087f5 0076f5 0064f5 0053f5 0041f5 0031f5 0027f5 0015f5 0004f5 0015e1 011eda 0032c5 004dab 005c9c 009466 059b62 00b04b 00cb31 02d624 00e716 00f702 00e700 00d700 00c800 01b700 02a700 029700 1a9b00 37a700 45ad00 57b500 62ba00 7bc500 99d200 9ad100 b5de00 d3eb00 d5e901 def000 fbf700 f9e600 fad800 fec700 feb700 f9a700 fd9800 fe8900 fe7800 fe6700 fe5700 fe4700 fe3700 fe2700 fe1900 f80600 e70303 d70205 c80007 c50018 cc0036 d6005f e5009f e60fe2 f704f8 d91bea'.split(' ').map(s=>parseInt(s,16))
 const ranks=new Map(palette.map((c,i)=>[c,i+1]))
 function read(rgba){
  const grid=new Uint8Array(width*width)
  for(let i=0;i<grid.length;i++){
   const j=i*4
   if(rgba[j+3]!==255)continue
   const r=rgba[j],g=rgba[j+1],b=rgba[j+2],color=(r<<16)|(g<<8)|b
   if(!ranks.has(color)){
    let best=28**2,rank=0
    palette.forEach((c,k)=>{
     const d=(r-(c>>16))**2+(g-((c>>8)&255))**2+(b-(c&255))**2
     if(d<best){best=d;rank=k+1}
    })
    if(ranks.size<2048)ranks.set(color,rank)
    grid[i]=rank
   }else grid[i]=ranks.get(color)
  }
  return grid
 }
 // Estimate translation using normalized similarity, excluding the missing
 // disk at BOTH ends. Penalize large displacements on weakly textured fields.
 function motion(a,b){
  let best=-1,flow=null
  for(let dy=-8;dy<=8;dy++)for(let dx=-8;dx<=8;dx++){
   let aa=0,bb=0,ab=0,n=0
   for(let y=-17;y<=17;y++)for(let x=-17;x<=17;x++){
    if(inside(x,y)||inside(x-dx,y-dy))continue
    const u=a[index(x,y)],v=b[index(x-dx,y-dy)]
    if(u&&v)n++
    aa+=u*u;bb+=v*v;ab+=u*v
   }
   if(n<30||!aa||!bb)continue
   const score=ab/Math.sqrt(aa*bb)-.001*(dx*dx+dy*dy)
   if(score>best){best=score;flow=[dx,dy]}
  }
  return best>=.56?flow:null
 }
 const ring=[],targets=[]
 for(let y=-10;y<=10;y++)for(let x=-10;x<=10;x++){
  if(inside(x,y))targets.push([x,y])
  else if(x*x+y*y<=100)ring.push([x,y])
 }
 // Never use a transparent sample as evidence of a measured zero.
 // It contributes only to the denominator of the support test.
 function sample(grid,x,y,spatial){
  let weight=0,support=0,sum=0,count=0
  function add(u,v){
   if(inside(u,v))return
   const d=(u-x)**2+(v-y)**2,w=spatial?1/(d+.5)**2:1/(d+1)
   weight+=w
   const value=grid[index(u,v)]
   if(value){support+=w;sum+=w*value;count++}
  }
  if(spatial){for(const [u,v] of ring)add(u,v)}
  else for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)add(x+i,y+j)
  return {value:support?sum/support:0,ratio:weight?support/weight:0,count}
 }
 function predict(grids){
  if(!grids.length)return []
  const [now,prior,older]=grids
  if(ring.filter(([x,y])=>now[index(x,y)]>0).length<10)return []
  const first=prior&&motion(now,prior),second=first&&older&&motion(prior,older)
  const out=[]
  for(const [x,y] of targets){
   const local=sample(now,x,y,true)
   if(local.count<8||local.ratio<.66)continue
   let advected=null,px=x,py=y
   for(const [step,grid] of [[first,prior],[second,older]]){
    if(!step)break
    px-=step[0];py-=step[1]
    if(inside(px,py))continue
    advected=sample(grid,px,py,false)
    break
   }
   const supported=advected&&advected.count>=3&&advected.ratio>=.55
   if(advected&&advected.ratio<.35&&local.ratio<.8)continue
   const value=supported&&Math.abs(advected.value-local.value)<=8 ? .2*advected.value+.8*local.value : local.value
   out.push({x,y,rank:Math.round(value),temporal:Boolean(supported)})
  }
  return out
 }
 return {predict,read,palette,targets,index,motion}
})()
if(typeof module!=='undefined')module.exports=RadarEstimate
