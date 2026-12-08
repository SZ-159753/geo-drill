import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9351;
const profile = await mkdtemp(join(tmpdir(), 'geo-drill-import-'));
const fileUrl = pathToFileURL('D:/AI设计/geo-drill/release/地学题场_单文件版.html').href;
const sample = process.env.SAMPLE_FILE || 'D:\\AI设计\\geo-drill\\sample\\地学仪器操作复习.pptx';
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function page() { for (let i = 0; i < 60; i += 1) { try { const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = pages.find((x) => x.type === 'page'); if (p) return p; } catch {} await sleep(200); } throw new Error('no chrome'); }
const target = await page();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
let id = 0; const pending = new Map(); const events = [];
ws.addEventListener('message', (event) => { const message = JSON.parse(event.data); if (message.id) { const p = pending.get(message.id); if (!p) return; pending.delete(message.id); message.error ? p.reject(new Error(message.error.message)) : p.resolve(message.result); } else events.push(message); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); ws.send(JSON.stringify({ id: next, method, params })); });
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval'); return r.result?.value; }
async function clickText(text, selector = 'button') { const ok = await evaluate(`(()=>{const n=[...document.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.textContent.trim().includes(${JSON.stringify(text)}));if(!n)return false;n.click();return true;})()`); if (!ok) throw new Error('missing ' + text); await sleep(300); }
async function shot(path) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(path, Buffer.from(r.data, 'base64')); }
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('DOM.enable');
  await send('Page.navigate', { url: fileUrl }); await sleep(1600);
  await clickText('资料导入');
  console.log('IMPORT_PAGE', await evaluate(`document.body.innerText.includes('把自己的资料变成练习题')`));
  const doc = await send('DOM.getDocument', { depth: -1 });
  const input = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (!input.nodeId) throw new Error('file input missing');
  await send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [sample] });
  await sleep(800);
  console.log('PARSED', await evaluate(`document.body.innerText.includes(${JSON.stringify(basename(sample))})`));
  await shot('D:/AI设计/geo-drill/release/import-pptx.png');
  await clickText('生成挖空题');
  await sleep(500);
  console.log('GENERATED', await evaluate(`document.body.innerText.includes('已生成')`));
  console.log('GENERATED_CARDS', await evaluate(`document.body.innerText.includes('张知识卡')`));
  await clickText('开始练习');
  await sleep(400);
  console.log('CLOZE', await evaluate(`Boolean(document.querySelector('.cloze-row input'))`));
  const answer = await evaluate(`(()=>{const n=document.querySelector('.cloze-row input'); if(!n)return ''; const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; setter.call(n,'日变站'); n.dispatchEvent(new Event('input',{bubbles:true})); return n.value;})()`);
  await sleep(100);
  await clickText('提交');
  await sleep(300);
  await clickText('解析与原文出处');
  await sleep(150);
  console.log('SOURCE', await evaluate(`(document.querySelector('.source-box')?.innerText || '').includes(${JSON.stringify(basename(sample))})`));
  await shot('D:/AI设计/geo-drill/release/import-answer.png');
  const errors = events.filter((event) => event.method === 'Runtime.exceptionThrown' || (event.method === 'Log.entryAdded' && ['error', 'warning'].includes(event.params?.entry?.level)));
  console.log('CONSOLE_ERRORS', errors.length);
  for (const item of errors.slice(0, 4)) console.log(JSON.stringify(item.params).slice(0, 800));
} catch (error) { console.error('IMPORT_TEST_FAILED', error.message); process.exitCode = 1; } finally { ws.close(); chrome.kill(); await sleep(300); await rm(profile, { recursive: true, force: true }).catch(() => {}); }
