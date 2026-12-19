const {launch,sleep}=require('./lib');
const ok=(n,c)=>console.log(c?'ok  ':'FAIL',n);
(async()=>{const {b,p}=await launch();const ev=(f,...a)=>p.evaluate(f,...a);
const pt=async(x,y)=>p.evaluate((x,y)=>{const r=document.getElementById('stage').getBoundingClientRect();return [r.left+x*S.ed.scale,r.top+y*S.ed.scale]},x,y);
const drag=async(a,c)=>{const [x1,y1]=await pt(...a),[x2,y2]=await pt(...c);await p.mouse.move(x1,y1);await p.mouse.down();await p.mouse.move((x1+x2)/2,(y1+y2)/2,{steps:4});await p.mouse.move(x2,y2,{steps:4});await p.mouse.up();};
await ev(()=>{S.ed.insertShape('rect');const e=S.ed.slide().els.at(-1);e.x=100;e.y=100;e.w=200;e.h=100;S.ed.renderStage();S.ed.commit();});
const id=await ev(()=>S.ed.sel[0]);
// move
await drag([150,150],[250,230]);
let g=await ev(()=>{const e=S.ed.find(S.ed.sel[0]);return [e.x,e.y]});console.log('moved',g);
ok('move by drag',Math.abs(g[0]-200)<=8&&Math.abs(g[1]-180)<=8);
// resize se handle
const box=await ev(()=>{const e=S.ed.find(S.ed.sel[0]);return [e.x,e.y,e.w,e.h]});
await drag([box[0]+box[2],box[1]+box[3]],[box[0]+box[2]+60,box[1]+box[3]+40]);
let g2=await ev(()=>{const e=S.ed.find(S.ed.sel[0]);return [e.w,e.h]});console.log('resized',g2);
ok('resize',g2[0]>=250&&g2[1]>=130);
// rotate
const cx=box[0]+g2[0]/2,top=box[1]-28;
await ev(()=>{const e=S.ed.find(S.ed.sel[0]);e.rot=0;S.ed.drawSel();});
const hr=await ev(()=>{const e=S.ed.find(S.ed.sel[0]);return [e.x+e.w/2,e.y-28/S.ed.scale]});
await drag(hr,[hr[0]+120,hr[1]+130]);
console.log('rot',await ev(()=>S.ed.find(S.ed.sel[0]).rot));
ok('rotate changed',await ev(()=>S.ed.find(S.ed.sel[0]).rot!==0));
// undo/redo
await ev(()=>S.ed.undo());ok('undo rotate',await ev(()=>S.ed.find(S.ed.sel[0])?.rot===0));
await ev(()=>S.ed.redo());
// copy paste
await ev(()=>{S.ed.copySel();S.ed.pasteClip()});ok('paste duplicates',await ev(()=>S.ed.slide().els.filter(e=>e.type==='shape').length===2));
// align, group, ungroup
await ev(()=>{S.ed.select(S.ed.slide().els.filter(e=>e.type==='shape').map(e=>e.id));S.ed.align('l')});
await ev(()=>S.ed.group());ok('group',await ev(()=>S.ed.slide().els.some(e=>e.type==='group')));
await ev(()=>S.ed.ungroup());ok('ungroup',await ev(()=>!S.ed.slide().els.some(e=>e.type==='group')));
// theme switch recolors
const c0=await ev(()=>S.ed.slide().els.find(e=>e.type==='shape').fill);
await ev(()=>S.ui.setTheme('Midnight'));
const c1=await ev(()=>S.ed.slide().els.find(e=>e.type==='shape').fill);
ok('theme recolors shape',c0!==c1);
// persistence
await sleep(1200);
await p.reload();await p.waitForFunction('window.S&&S.ready');
ok('persisted after reload',await ev(()=>S.ed.doc.theme==='Midnight'&&S.ed.slide().els.filter(e=>e.type==='shape').length===2));
// palette & find
await ev(()=>S.ui.run('tools.palette'));await sleep(100);await p.keyboard.type('zoom');await sleep(100);
ok('palette lists results',await ev(()=>document.querySelectorAll('.pal-item').length>0));
await p.screenshot({path:'s6a.png'});await p.keyboard.press('Escape');
// menus
await ev(()=>document.querySelector('.menu-btn:nth-child(5)').click());await sleep(100);await p.screenshot({path:'s6b.png'});
await p.keyboard.press('Escape');await ev(()=>S.ui.closePops(0));
// present mode with animation
await ev(()=>{S.ed.addSlide('content');const e=S.ed.slide().els.find(x=>x.ph==='body');e.anim={k:'fly',trig:'click',d:300,dl:0,dir:'l',out:false};S.ed.commit();S.ed.doc.slides[S.ed.cur].trans={k:'push',d:300};S.ed.gotoSlide(0);});
await ev(()=>S.present.start(0));await sleep(300);
await p.keyboard.press('ArrowRight');await sleep(800);
ok('present advanced',await ev(()=>!document.getElementById('present').classList.contains('hidden')&&/2 \/ 2/.test(document.getElementById('present-hud').textContent)));
await p.screenshot({path:'s6c.png'});
await p.keyboard.press('Escape');await sleep(100);
ok('present exited',await ev(()=>document.getElementById('present').classList.contains('hidden')));
ok('no page errors',p.errs.length===0);
await Promise.race([b.close(),new Promise(r=>setTimeout(r,3000))]);process.exit(0);})();
