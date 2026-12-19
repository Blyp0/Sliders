const pp=require('puppeteer-core');
exports.launch=async(opts={})=>{const b=await pp.launch({executablePath:process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--allow-file-access-from-files'],...opts});
const p=await b.newPage();await p.setViewport({width:1440,height:900});
p.errs=[];p.on('pageerror',e=>{p.errs.push(e.message);console.log('PAGEERR',e.message)});p.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text())});
await p.evaluateOnNewDocument(()=>{try{localStorage.setItem('sliders:seen','1')}catch(e){}});await p.goto('file://'+require('path').resolve(__dirname,'..','index.html')+'');await p.waitForFunction('window.S&&S.ready',{timeout:8000}).catch(()=>console.log('NOT READY'));
return {b,p}};
exports.sleep=ms=>new Promise(r=>setTimeout(r,ms));
