const {launch,sleep}=require('./lib');const fs=require('fs');
const ok=(n,c)=>console.log(c?'ok  ':'FAIL',n);
(async()=>{const {b,p}=await launch();const ev=(f,...a)=>p.evaluate(f,...a);
await ev(()=>{S.files.open(S.sample(),{})});await sleep(300);
const grab=(fn)=>ev(async(fn)=>{const old=URL.createObjectURL;let cap=null,name=null;URL.createObjectURL=(bl)=>{cap=bl;return old(bl)};
 const oc=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){name=this.download};
 await eval(fn);await new Promise(r=>setTimeout(r,1500));HTMLAnchorElement.prototype.click=oc;URL.createObjectURL=old;
 if(!cap)return null;const u=new Uint8Array(await cap.arrayBuffer());let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return {name,type:cap.type,b64:btoa(s)}},fn);
let r=await grab('S.files.exportPng(false)');ok('png export',r&&r.type==='image/png'&&r.b64.length>5000);if(r)fs.writeFileSync('ex.png',Buffer.from(r.b64,'base64'));
r=await grab('S.files.exportHtml()');ok('html export',r&&/sliders-doc/.test(Buffer.from(r.b64,'base64').toString()));if(r)fs.writeFileSync('ex.html',Buffer.from(r.b64,'base64'));
r=await grab('S.files.saveFile()');ok('json save',r&&JSON.parse(Buffer.from(r.b64,'base64')).format==='sliders');
const json=r&&Buffer.from(r.b64,'base64').toString();
// reopen saved json
const re=await ev(async(j)=>{const f=new File([j],'x.sliders.json');await S.files.openFile(f);return S.ed.doc.slides.length},json);ok('reopen json',re===6);
// table editing
await ev(()=>{S.ed.gotoSlide(3);});await sleep(200);
await ev(()=>{const e=S.ed.slide().els.find(x=>x.type==='table');S.ed.select([e.id]);S.cells.start(e,S.ed.nodeOf(e.id).querySelector('td[data-r="2"][data-c="0"]'))});
await p.keyboard.type('Edited');await p.keyboard.press('Tab');await p.keyboard.type('Next');await ev(()=>S.cells.finish());
ok('table cell edit+tab',await ev(()=>{const e=S.ed.slide().els.find(x=>x.type==='table');return e.rows[2].cells[0].t==='Edited'&&e.rows[2].cells[1].t==='Next'}));
await ev(()=>{const e=S.ed.slide().els.find(x=>x.type==='table');S.cells.sel={id:e.id,r0:1,c0:0,r1:1,c1:0};S.ui.run('table.rowBelow')});
ok('add row',await ev(()=>S.ed.slide().els.find(x=>x.type==='table').rows.length===5));
// find replace
const n=await ev(()=>{let c=0;S.ed.doc.slides.forEach(s=>S.model.walk(s.els,e=>{if(e.paras)e.paras.forEach(p=>p.runs.forEach(r=>{if(/Sliders/.test(r.t)){c++}}))}));return c});console.log('find hits',n);
// image insert via file
await ev(async()=>{const c=document.createElement('canvas');c.width=300;c.height=200;c.getContext('2d').fillRect(0,0,300,200);const bl=await new Promise(r=>c.toBlob(r,'image/png'));await S.ed.addImageFile(new File([bl],'a.png',{type:'image/png'}))});
ok('image inserted',await ev(()=>S.ed.slide().els.at(-1).type==='image'));
// a11y
const iss=await ev(()=>S.ui.a11yIssues().length);console.log('a11y issues',iss);ok('a11y flags missing alt',iss>=1);
// command palette run
await ev(()=>S.ui.run('arr.rot90'));ok('rot90',await ev(()=>S.ed.slide().els.at(-1).rot===90));
// notes + hidden slide
await ev(()=>{S.ed.gotoSlide(2);S.ui.run('slide.hide')});ok('hidden',await ev(()=>S.ed.slide().hidden));
ok('no page errors',p.errs.length===0);console.log(p.errs);
await Promise.race([b.close(),new Promise(r=>setTimeout(r,3000))]);process.exit(0);})();
