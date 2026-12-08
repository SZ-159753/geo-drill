import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9356;
const profile = await mkdtemp(join(tmpdir(), 'geo-drill-phase3-'));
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
  console.log('WORKBENCH', await evaluate(`Boolean(document.querySelector('.sidebar')) && Boolean(document.querySelector('.goal-ring')) && document.querySelectorAll('.learning-path-grid > button').length === 4`));
  console.log('HOME_FONT', await evaluate(`getComputedStyle(document.querySelector('.workbench-head h1')).fontSize`));
  await shot('D:/AI设计/geo-drill/release/phase3-workbench.png');

  await clickText('知识图谱'); await sleep(250);
  console.log('GRAPH_NODES', await evaluate(`document.querySelectorAll('.graph-node').length`));
  await evaluate(`(()=>{const n=[...document.querySelectorAll('.graph-node')].find(el=>el.textContent.includes('重力勘探'));n?.dispatchEvent(new MouseEvent('click',{bubbles:true}));})()`); await sleep(150);
  console.log('GRAPH_DETAIL', await evaluate(`document.querySelector('.graph-detail h2')?.textContent.includes('重力勘探')`));
  await shot('D:/AI设计/geo-drill/release/phase3-graph.png');

  await clickText('公式工具箱'); await sleep(250);
  console.log('FORMULAS', await evaluate(`document.querySelectorAll('.formula-card').length`));
  console.log('FORMULA_FONT', await evaluate(`getComputedStyle(document.querySelector('.formula-expression')).fontSize`));
  await shot('D:/AI设计/geo-drill/release/phase3-formulas.png');

  await clickText('图表判读'); await sleep(250);
  console.log('VISUAL_CARDS', await evaluate(`document.querySelectorAll('.visual-card').length`));
  await shot('D:/AI设计/geo-drill/release/phase3-visual.png');
  await clickText('开始图表训练'); await sleep(300);
  console.log('FIGURE_QUIZ', await evaluate(`Boolean(document.querySelector('.question-figure'))`));
  console.log('QUIZ_COLUMNS', await evaluate(`getComputedStyle(document.querySelector('.quiz-workspace')).gridTemplateColumns.split(' ').length`));
  await evaluate(`(()=>{const n=document.querySelector('.support-note textarea');const s=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;s.call(n,'这是一个复习笔记');n.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(150);
  console.log('NOTE_SAVED', await evaluate(`Object.values(JSON.parse(localStorage.getItem('geo-drill-question-notes')||'{}')).includes('这是一个复习笔记')`));
  await shot('D:/AI设计/geo-drill/release/phase3-quiz.png');
  await evaluate(`document.querySelector('.qb-back')?.click()`); await sleep(250);

  await clickText('综合模拟'); await sleep(250);
  console.log('MOCK_PAGE', await evaluate(`document.body.innerText.includes('综合模拟') && Boolean(document.querySelector('.mock-options'))`));
  await clickText('开始综合模拟'); await sleep(300);
  console.log('MOCK_STARTED', await evaluate(`Boolean(document.querySelector('.question-card')) && document.querySelector('.qb-title')?.innerText.includes('综合模拟')`));
  await evaluate(`document.querySelector('.qb-back')?.click()`); await sleep(250);

  await clickText('学习报告'); await sleep(250);
  console.log('REPORT_PAGE', await evaluate(`document.body.innerText.includes('学习报告') && Boolean(document.querySelector('.report-head-actions'))`));
  await shot('D:/AI设计/geo-drill/release/phase3-report.png');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: fileUrl }); await sleep(1200);
  console.log('MOBILE_HEADER', await evaluate(`Boolean(document.querySelector('.mobile-header'))`));
  console.log('MOBILE_OVERFLOW', await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`));
  await shot('D:/AI设计/geo-drill/release/phase3-mobile-workbench.png');
  await evaluate(`document.querySelector('.mobile-menu-btn')?.click()`); await sleep(200);
  console.log('MOBILE_MENU', await evaluate(`document.querySelector('.sidebar')?.classList.contains('is-open')`));
  await shot('D:/AI设计/geo-drill/release/phase3-mobile-menu.png');
  const errors = events.filter((event) => event.method === 'Runtime.exceptionThrown' || (event.method === 'Log.entryAdded' && ['error', 'warning'].includes(event.params?.entry?.level)));
  console.log('CONSOLE_ERRORS', errors.length);
} catch (error) { console.error('PHASE3_TEST_FAILED', error.message); process.exitCode = 1; } finally { ws.close(); chrome.kill(); await sleep(300); await rm(profile, { recursive: true, force: true }).catch(() => {}); }