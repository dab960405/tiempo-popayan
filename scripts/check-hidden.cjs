// Start REPLAY before running. Optional diagnostic of the exact production PNGs.
const fs=require('node:fs')
const {chromium}=require('playwright')
const base='http://127.0.0.1:'+(process.env.PORT||8788)
async function main(){
 const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--disable-crashpad-for-testing','--disable-gpu']})
 try{
  const page=await browser.newPage()
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  await page.goto(base)
  await page.waitForFunction(()=>window.radarReport?.products?.munchique.sequence)
  const triples=await page.evaluate(async()=>{
   const frames=window.radarReport.products.munchique.sequence.frames
   const canvas=document.createElement('canvas')
   canvas.width=320;canvas.height=295
   const ctx=canvas.getContext('2d',{willReadFrequently:true})
   const samples=[]
   // Fixed grid specified independently of the amount or direction of echoes.
   const points=[]
   for(let y=37;y<=257;y+=44)for(let x=38;x<=282;x+=40){
    if(Math.hypot(x-150,y-155)<48||Math.hypot(x-63,y-137)<49)continue
    points.push([x,y])
   }
   const triples=[]
   for(const [i,f] of frames.entries()){
    const img=new Image();img.src=f.url;await img.decode()
    ctx.clearRect(0,0,320,295);ctx.drawImage(img,0,0)
    samples[i]=points.map(([x,y])=>btoa(String.fromCharCode(...RadarEstimate.read(ctx.getImageData(x-32,y-32,65,65).data))))
    if(i<2||Date.parse(f.observedAt)-Date.parse(frames[i-2].observedAt)!==600000)continue
    for(let j=0;j<points.length;j++)triples.push([samples[i][j],samples[i-1][j],samples[i-2][j]])
   }
   return triples
  })
  console.log(triples.length,'triples')
  fs.writeFileSync(process.argv[2]||'masked.json',JSON.stringify(triples))
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})