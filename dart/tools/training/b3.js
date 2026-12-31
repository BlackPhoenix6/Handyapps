// Aufruf: b3.js k N thr -> Treffer mit aktuellem Kern
const fs=require('fs'),S=__dirname+'/',C=require(process.env.CORE||'../../core.js'),L=JSON.parse(fs.readFileSync(S+'raw3/list.json'));const [k,N,thr]=process.argv.slice(2).map(Number);const out=[];
L.forEach((e,i)=>{if(i%N!==k)return;const c=new Uint8ClampedArray(fs.readFileSync(S+'raw3/'+i+'c')),r=new Uint8ClampedArray(fs.readFileSync(S+'raw3/'+i+'r')),H=C.calibrate(e.pts),m=C.dartMask(H,e.w,e.h,e.cam);const t0=Date.now();
const q=C.findDart(c,r,m,e.w,e.h,{thr:thr||e.thr||35,H,cam:e.cam,rings:e.rings});const o={i,st:q.status,ms:Date.now()-t0,sc:q.score&&+q.score.toFixed(1),mg:q.margin&&+q.margin.toFixed(2),area:q.area};
if(q.tip){const p=C.fixRing(e.rings,C.apply(H,q.tip.x,q.tip.y)),s=C.scoreAt(p.x,p.y);o.l=s.label;o.tip=[q.tip.x|0,q.tip.y|0];o.tail=q.tail&&[q.tail.x|0,q.tail.y|0];}
out.push(o);console.log(JSON.stringify(Object.assign(o,{found:e.found,fix:e.fixed?e.fix:undefined})));});
