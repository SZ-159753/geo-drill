import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'; const PORT=9353;
const profile=await mkdtemp(join(tmpdir(),'geo-drill-wrongbook-'));
const fileUrl=pathToFileURL('D:/AI设计/geo-drill/release/地学题场_单文件版.html').href;
const chrome=spawn(CHROME,['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'--window-size=1440,1000','about:blank'],{stdio:['ignore','ignore','pipe']});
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
  await send('Page.navigate',{url:fileUrl});await sleep(1500);
  await ev(`localStorage.removeItem('geo-drill-history'); localStorage.removeItem('geo-drill-wrong-book'); location.reload()`);await sleep(1400);
  await clickText('专项练习');await sleep(250);
  await clickText('开始答题');await sleep(250);
  for(let i=0;i<8;i+=1){
    await ev(`document.querySelector('.option')?.click()`);await sleep(120);
    await clickText(i===7?'交卷':'下一题');
    if(i===7){await clickText('确认交卷');}
  }
  await sleep(250);
  await clickText('回到首页');await sleep(250);
  await clickText('错题本');await sleep(250);
  console.log('WRONGBOOK_ITEMS',await ev(`document.querySelectorAll('.wrongbook-item').length`));
  await shot('D:/AI设计/geo-drill/release/wrongbook.png');
  await clickText('开始练错题本');await sleep(250);
  console.log('WRONGBOOK_QUIZ',await ev(`document.body.innerText.includes('错题本') && Boolean(document.querySelector('.question-card'))`));
  await shot('D:/AI设计/geo-drill/release/wrongbook-quiz.png');
  await clickText('返回');await sleep(250);
  await clickText('学习报告');await sleep(200);
  console.log('HISTORY_ROWS',await ev(`document.querySelectorAll('.learning-data-grid .recent-list > div').length`));
  await shot('D:/AI设计/geo-drill/release/history.png');
  await ev(`(()=>{const arr=Array.from({length:20},(_,i)=>({at:Date.now()-i*1000,accuracy:50,total:10,correct:5,seconds:60,category:'knowledge',title:'测试记录 '+i}));localStorage.setItem('geo-drill-history',JSON.stringify(arr));location.reload();})()`);await sleep(1300);
  await clickText('学习报告');await sleep(250);
  console.log('HISTORY_CAP',await ev(`document.querySelectorAll('.learning-data-grid .recent-list > div').length`));
  const errors=events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&['error','warning'].includes(e.params?.entry?.level)));console.log('CONSOLE_ERRORS',errors.length);
}catch(e){console.error('WRONGBOOK_TEST_FAILED',e.message);process.exitCode=1;}finally{ws.close();chrome.kill();await sleep(300);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
