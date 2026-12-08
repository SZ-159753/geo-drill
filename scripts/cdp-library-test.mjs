import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9355;
const profile = await mkdtemp(join(tmpdir(), 'geo-drill-library-'));
const fileUrl = pathToFileURL('D:/AI设计/geo-drill/release/地学题场_单文件版.html').href;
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
async function shot(path) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(path, Buffer.from(r.data, 'base64')); }
async function clickText(text, selector = 'button') { const ok = await evaluate(`(()=>{const n=[...document.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.textContent.trim().includes(${JSON.stringify(text)}));if(!n)return false;n.click();return true;})()`); if (!ok) throw new Error('missing ' + text); await sleep(250); }

try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Page.navigate', { url: fileUrl }); await sleep(1500);
  console.log('HOME_FONT', await evaluate(`getComputedStyle(document.querySelector('.workbench-head h1')).fontSize`));
  await clickText('知识题库'); await sleep(300);
  console.log('LIBRARY_PAGE', await evaluate(`document.body.innerText.includes('题库中心')`));
  console.log('KNOWLEDGE_DOMAINS', await evaluate(`document.querySelectorAll('.library-domain-card').length`));
  console.log('LIBRARY_FONT', await evaluate(`getComputedStyle(document.querySelector('.library-domain-top')).fontSize`));
  await shot('D:/AI设计/geo-drill/release/library.png');

  await evaluate(`document.querySelectorAll('.library-tabs button')[1]?.click()`); await sleep(200);
  console.log('OPERATION_DOMAINS', await evaluate(`document.querySelectorAll('.library-domain-card').length`));
  await evaluate(`(()=>{const n=document.querySelector('.library-search input');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(n,'日变站');n.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(250);
  console.log('SEARCH_RESULTS', await evaluate(`document.querySelectorAll('.question-preview').length`));
  await shot('D:/AI设计/geo-drill/release/library-search.png');
  await clickText('练习这组题'); await sleep(300);
  console.log('SEARCH_QUIZ', await evaluate(`Boolean(document.querySelector('.question-card'))`));
  await evaluate(`document.querySelector('.bottom-icon-btn')?.click()`); await sleep(180);
  console.log('FAVORITED', await evaluate(`document.querySelector('.bottom-icon-btn')?.classList.contains('is-favorite')`));
  await evaluate(`document.querySelector('.qb-back')?.click()`); await sleep(250);
  await clickText('知识题库'); await sleep(250);
  await evaluate(`document.querySelector('.favorites-entry')?.click()`); await sleep(250);
  console.log('FAVORITES_PAGE', await evaluate(`document.body.innerText.includes('收藏夹') && document.querySelectorAll('.favorite-item').length === 1`));
  await shot('D:/AI设计/geo-drill/release/favorites.png');
  await clickText('练习全部收藏'); await sleep(250);
  console.log('FAVORITE_QUIZ', await evaluate(`document.body.innerText.includes('收藏夹') && Boolean(document.querySelector('.question-card'))`));

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: fileUrl }); await sleep(1200);
  await evaluate(`document.querySelector('.mobile-menu-btn')?.click()`); await sleep(150);
  await clickText('知识题库'); await sleep(300);
  console.log('MOBILE_OVERFLOW', await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`));
  console.log('MOBILE_COLUMNS', await evaluate(`getComputedStyle(document.querySelector('.library-domain-grid')).gridTemplateColumns.split(' ').length`));
  console.log('MOBILE_FONT', await evaluate(`getComputedStyle(document.querySelector('.library-domain-top')).fontSize`));
  await shot('D:/AI设计/geo-drill/release/mobile-library.png');
  const errors = events.filter((event) => event.method === 'Runtime.exceptionThrown' || (event.method === 'Log.entryAdded' && ['error', 'warning'].includes(event.params?.entry?.level)));
  console.log('CONSOLE_ERRORS', errors.length);
} catch (error) { console.error('LIBRARY_TEST_FAILED', error.message); process.exitCode = 1; } finally { ws.close(); chrome.kill(); await sleep(300); await rm(profile, { recursive: true, force: true }).catch(() => {}); }
