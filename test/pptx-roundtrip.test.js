const {launch,sleep}=require('./lib');const fs=require('fs');
const ok=(n,c)=>console.log(c?'ok  ':'FAIL',n);
(async()=>{const {b,p}=await launch();const ev=(f,...a)=>p.evaluate(f,...a);
// build a rich deck
await ev(()=>{
  const ed=S.ed,M=S.model;
  ed.addSlide('content');
  const s=ed.slide();
  s.notes='Remember to smile\nSecond line';s.trans={k:'fade',d:700};
  s.els.find(e=>e.ph==='title').paras=[M.mkPara('',{runs:[{t:'Quarterly '},{t:'results',b:true,c:'#e8590c'}]})];
  ed.addSlide('blank');
  ed.insertShape('star5');ed.insertShape('heart');ed.insertShape('arrowR');
  ed.insertTable(3,3);ed.slide().els.at(-1).rows[1].cells[1].t='42';
  ed.insertChart('pie');ed.insertChart('line');
  const l=M.mk(ed.doc,'line',{x:100,y:480,w:400,stroke:'#e03131',sw:5,at:'arrow',ah:'dot'});ed.addEl(l);
  ed.select(ed.slide().els.slice(0,2).map(e=>e.id));ed.group();
  // image
  const c=document.createElement('canvas');c.width=64;c.height=48;const g=c.getContext('2d');g.fillStyle='#09f';g.fillRect(0,0,64,48);g.fillStyle='#fc0';g.fillRect(10,10,30,20);
  ed.placeImage(c.toDataURL('image/png'),64,48);
  ed.doc.footer={num:true,text:'Acme Inc'};ed.renderAll();ed.commit();
});
await sleep(300);
const before=await ev(()=>({n:S.ed.doc.slides.length,types:S.ed.doc.slides.flatMap(s=>s.els.map(e=>e.type))}));
console.log(JSON.stringify(before));
// export pptx in page -> base64
const b64=await ev(async()=>{
  const F=S.files;let blob=null;
  const orig=S.download;
  const origDl=S.download;
  // intercept download
  const old=window.URL.createObjectURL;let captured=null;
  window.URL.createObjectURL=(bl)=>{captured=bl;return old(bl)};
  await F.exportPptx();await new Promise(r=>setTimeout(r,200));
  window.URL.createObjectURL=old;
  const buf=new Uint8Array(await captured.arrayBuffer());let s='';for(let i=0;i<buf.length;i+=0x8000)s+=String.fromCharCode.apply(null,buf.subarray(i,i+0x8000));return btoa(s);
});
fs.writeFileSync('rt.pptx',Buffer.from(b64,'base64'));console.log('pptx bytes',Buffer.from(b64,'base64').length);
// import back
const after=await ev(async(b64)=>{
  const bin=atob(b64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
  const r=await S.pptxImport.importPptx(u.buffer);
  return {n:r.doc.slides.length,notes:r.doc.slides.map(s=>s.notes),trans:r.doc.slides.map(s=>s.trans.k),types:r.doc.slides.flatMap(s=>s.els.map(e=>e.type)),skipped:r.report.skipped,
   text:r.doc.slides.flatMap(s=>s.els.filter(e=>e.paras).map(e=>S.model.toPlain(e.paras))).filter(Boolean).slice(0,6)};
},b64);
console.log(JSON.stringify(after));
ok('slide count roundtrip',after.n===before.n);
ok('notes roundtrip',after.notes.some(n=>n.includes('Remember to smile')));
ok('transition roundtrip',after.trans.includes('fade'));
ok('has table+image+group',after.types.includes('table')&&after.types.includes('image')&&after.types.includes('group'));
ok('no page errors',p.errs.length===0);
await Promise.race([b.close(),new Promise(r=>setTimeout(r,3000))]);process.exit(0);})();
