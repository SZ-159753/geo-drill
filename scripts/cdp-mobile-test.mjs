import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'; const PORT=9352;
const profile=await mkdtemp(join(tmpdir(),'geo-drill-mobile-'));
const fileUrl=pathToFileURL('D:/AI设计/geo-drill/release/地学题场_单文件版.html').href;
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function page(){for(let i=0;i<60;i++){try{const a=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=a.find(x=>x.type==='page');if(p)return p;}catch{}await sleep(200);}throw new Error('no chrome');}
const t=await page();const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
let id=0;const pending=new Map();const events=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}else events.push(m);});
const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'eval');return r.result?.value;};
async function shot(path){const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(path,Buffer.from(r.data,'base64'));}
async function clickText(text,selector='button'){const ok=await ev(`(()=>{const n=[...document.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.textContent.trim().includes(${JSON.stringify(text)}));if(!n)return false;n.click();return true;})()`);if(!ok)throw new Error('missing '+text);await sleep(250);}
try{
  await send('Runtime.enable');await send('Page.enable');await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Page.navigate',{url:fileUrl});await sleep(1600);
  console.log('HOME_OVERFLOW',await ev(`document.documentElement.scrollWidth > innerWidth + 1`));
  await shot('D:/AI设计/geo-drill/release/mobile-home.png');
  await ev(`document.querySelector('.mobile-menu-btn')?.click()`);await sleep(150);await clickText('专项练习');await sleep(300);
  await clickText('开始答题');await sleep(300);
  console.log('QUIZ_OVERFLOW',await ev(`document.documentElement.scrollWidth > innerWidth + 1`));
  console.log('BOTTOM_SAFE',await ev(`(()=>{const r=document.querySelector('.bottom-bar').getBoundingClientRect();return Math.round(innerHeight-r.bottom)===0 && r.height>=60;})()`));
  await shot('D:/AI设计/geo-drill/release/mobile-quiz.png');
  await ev(`document.querySelector('.qb-sheet-btn')?.click()`);await sleep(250);
  console.log('SHEET_BOTTOM',await ev(`(()=>{const r=document.querySelector('.answer-sheet').getBoundingClientRect();return Math.round(r.left)===0 && Math.round(r.width)===390;})()`));
  console.log('SHEET_COLS',await ev(`getComputedStyle(document.querySelector('.answer-grid')).gridTemplateColumns.split(' ').length`));
  await shot('D:/AI设计/geo-drill/release/mobile-sheet.png');
  const errors=events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&['error','warning'].includes(e.params?.entry?.level)));console.log('CONSOLE_ERRORS',errors.length);
}catch(e){console.error('MOBILE_FAILED',e.message);process.exitCode=1;}finally{ws.close();chrome.kill();await sleep(300);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
