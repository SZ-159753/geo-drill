import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9354;
const profile = await mkdtemp(join(tmpdir(), 'geo-drill-learning-'));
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
  await clickText('知识卡片'); await sleep(300);
  console.log('LEARN_PAGE', await evaluate(`document.body.innerText.includes('学习中心')`));
  console.log('DOMAIN_CARDS', await evaluate(`document.querySelectorAll('.learning-domain-card').length`));
  console.log('NEW_DOMAINS', await evaluate(`document.body.innerText.includes('电磁法') && document.body.innerText.includes('工程与环境物探')`));
  await shot('D:/AI设计/geo-drill/release/learning-center.png');

  const opened = await evaluate(`(()=>{const card=[...document.querySelectorAll('.learning-domain-card')].find((el)=>el.innerText.includes('电磁法'));if(!card)return false;card.querySelector('button')?.click();return true;})()`);
  if (!opened) throw new Error('electromagnetic card group missing');
  await sleep(300);
  console.log('CARD_STUDY', await evaluate(`Boolean(document.querySelector('.knowledge-card'))`));
  console.log('CARD_FONT', await evaluate(`getComputedStyle(document.querySelector('.knowledge-summary')).fontSize`));
  await shot('D:/AI设计/geo-drill/release/knowledge-card.png');
  for (let i = 0; i < 20 && await evaluate(`Boolean(document.querySelector('.mark-known'))`); i += 1) { await evaluate(`document.querySelector('.mark-known')?.click()`); await sleep(180); }
  console.log('CARD_FINISH', await evaluate(`Boolean(document.querySelector('.card-finish'))`));
  console.log('CARD_PROGRESS_SAVED', await evaluate(`Object.keys(JSON.parse(localStorage.getItem('geo-drill-card-progress')||'{}')).length`));
  await shot('D:/AI设计/geo-drill/release/card-finish.png');
  await evaluate(`document.querySelector('.card-finish .btn.secondary')?.click()`); await sleep(250);
  const dashboard = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find((el)=>el.innerText.includes('查看学习数据'));if(!b)return false;b.click();return true;})()`);
  if (!dashboard) throw new Error('dashboard button missing');
  await sleep(300);
  console.log('DASHBOARD', await evaluate(`document.body.innerText.includes('最近 7 天练习量') && Boolean(document.querySelector('.activity-bars'))`));
  console.log('DOMAIN_BARS', await evaluate(`document.querySelectorAll('.domain-bar').length`));
  await shot('D:/AI设计/geo-drill/release/learning-dashboard.png');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: fileUrl }); await sleep(1200);
  await evaluate(`document.querySelector('.mobile-menu-btn')?.click()`); await sleep(150);
  await clickText('知识卡片'); await sleep(300);
  console.log('MOBILE_OVERFLOW', await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`));
  console.log('MOBILE_COLUMNS', await evaluate(`getComputedStyle(document.querySelector('.learning-domain-grid')).gridTemplateColumns.split(' ').length`));
  await shot('D:/AI设计/geo-drill/release/mobile-learning.png');
  const errors = events.filter((event) => event.method === 'Runtime.exceptionThrown' || (event.method === 'Log.entryAdded' && ['error', 'warning'].includes(event.params?.entry?.level)));
  console.log('CONSOLE_ERRORS', errors.length);
} catch (error) { console.error('LEARNING_TEST_FAILED', error.message); process.exitCode = 1; } finally { ws.close(); chrome.kill(); await sleep(300); await rm(profile, { recursive: true, force: true }).catch(() => {}); }
