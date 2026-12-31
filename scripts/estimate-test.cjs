'use strict'
const assert=require('node:assert/strict')
const R=require('../web/estimate.js')
const fs=require('node:fs')
const grid=(fn)=>Uint8Array.from({length:65*65},(_,i)=>fn(i%65-32,Math.floor(i/65)-32))
const mask=a=>{const b=a.slice();for(const [x,y] of R.targets)b[R.index(x,y)]=0;return b}
const flat=grid(()=>30)
const empty=grid(()=>0)
const moving=grid((x,y)=>x>=-5&&x<=9&&y>=-9&&y<=8?35:0)
const previous=grid((x,y)=>x>=-10&&x<=4&&y>=-8&&y<=9?35:0)
assert.deepEqual(R.motion(mask(moving),mask(previous)),[5,-1])
assert.equal(R.predict([empty,moving]).length,0)
assert.equal(R.predict([mask(flat)]).length,97)
assert.equal(R.predict([mask(moving),mask(previous)]).some(p=>p.temporal),true)
assert.deepEqual(R.predict([flat,previous]),R.predict([mask(flat),mask(previous)]))
for(const p of R.predict([flat,flat])){
 assert.equal(p.rank,30)
 assert.ok(p.x*p.x+p.y*p.y<=5.5**2)
}
assert.equal(R.predict([grid((x,y)=>x===7&&y===0?60:0)]).length,0)
console.log("OK movimiento, máscara, señal aislada, campo uniforme, fotograma vacío")
function evaluate(triples){
 const counts=()=>({paint:0,match:0,available:0,temporal:0,skipped:0,abs:0})
 const all=[counts(),counts()]
 for(const {key,frames,valid} of triples){
  const [now]=frames
  const measured=R.targets.filter(([x,y])=>now[R.index(x,y)]>0).length
  const input=frames.map(mask)
  const estimates=[R.predict(input.slice(0,1)),R.predict(input)]
  // A deliberately corrupted center must not influence any step.
  assert.deepEqual(estimates[1],R.predict(frames))
  estimates.forEach((cells,i)=>{
   const s=all[i]
   s.available+=measured
   for(const p of cells){
    const j=R.index(p.x,p.y)
    if(valid&&!valid[j]){s.skipped++;continue}
    s.paint++
    if(p.temporal)s.temporal++
    if(now[j]){s.match++;s.abs+=Math.abs(p.rank-now[j])}
   }
  })
  if(valid)console.log(key,'referencia',measured,'estimación',estimates[1].length,'coinciden',estimates[1].filter(p=>now[R.index(p.x,p.y)]).length)
 }
 console.log('n =',triples.length,'espacial / combinada',all)
}
if(process.argv[2]){
 const samples=Object.values(JSON.parse(fs.readFileSync(process.argv[2])))
 assert.equal(samples.length,15)
 const triples=[]
 for(let i=2;i<samples.length;i+=3){
  const d=samples[i]
  const seq=samples.slice(i-2,i+1).reverse()
  assert.ok(seq.every((v,j)=>Math.abs(Date.parse(d.time)-Date.parse(v.time)-j*300000)<3000))
  triples.push({key:d.time,frames:seq.map(x=>x.grid),valid:d.valid})
 }
 evaluate(triples)
}
if(process.argv[3]){
 const data=JSON.parse(fs.readFileSync(process.argv[3]))
 const triples=[]
 for(const [k,seq] of data.entries()){
  const frames=seq.map(b=>Uint8Array.from(Buffer.from(b,'base64')))
  assert.equal(frames[0].length,65*65)
  triples.push({key:k,frames})
 }
 evaluate(triples)
}