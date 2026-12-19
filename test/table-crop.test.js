const {launch,sleep}=require('./lib');
const ok=(n,c)=>console.log(c?'ok  ':'FAIL',n);
(async()=>{const {b,p}=await launch();const ev=(f,...a)=>p.evaluate(f,...a);

await ev(()=>{S.ed.reset(S.model.newDoc(),{});S.ed.insertTable(3,3)});await sleep(200);
const pt=async(x,y)=>p.evaluate((x,y)=>{const r=document.getElementById('stage').getBoundingClientRect();return [r.left+x*S.ed.scale,r.top+y*S.ed.scale]},x,y);
const drag=async(a,c)=>{const [x1,y1]=await pt(...a),[x2,y2]=await pt(...c);await p.mouse.move(x1,y1);await p.mouse.down();await p.mouse.move((x1+x2)/2,(y1+y2)/2,{steps:3});await p.mouse.move(x2,y2,{steps:3});await p.mouse.up();};
const t=await ev(()=>{const e=S.ed.slide().els.at(-1);return {x:e.x,y:e.y,cols:e.cols,rows:e.rows.map(r=>r.h)}});console.log(JSON.stringify(t));
// drag border between col0/col1 right by 60
await drag([t.x+t.cols[0]-1,t.y+20],[t.x+t.cols[0]+59,t.y+20]);
const c=await ev(()=>S.ed.slide().els.at(-1).cols);console.log(c);ok('col resize',c[0]>t.cols[0]+40&&c[1]<t.cols[1]-40);
const rb=t.y+t.rows[0];await drag([t.x+100,rb-1],[t.x+100,rb+30]);
ok('row resize',await ev(()=>S.ed.slide().els.at(-1).rows[0].h)>t.rows[0]+20);
// image crop
await ev(async()=>{const c=document.createElement('canvas');c.width=400;c.height=300;const g=c.getContext('2d');g.fillStyle='#09f';g.fillRect(0,0,400,300);S.ed.placeImage(c.toDataURL(),400,300)});
const im=await ev(()=>{const e=S.ed.slide().els.at(-1);S.ed.cropping=e.id;S.ed.drawSel();return {x:e.x,y:e.y,w:e.w,h:e.h}});
await drag([im.x+im.w,im.y+im.h/2],[im.x+im.w-100,im.y+im.h/2]);
const after=await ev(()=>{const e=S.ed.slide().els.at(-1);return {w:e.w,h:e.h,crop:e.crop}});console.log(JSON.stringify(after));
ok('crop east',Math.abs(after.w-(im.w-100))<4&&after.crop.r>0.1&&Math.abs(after.h-im.h)<2);
ok('no errs',p.errs.length===0);await Promise.race([b.close(),new Promise(r=>setTimeout(r,3000))]);process.exit(0);})();
