import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9350;
const profile = await mkdtemp(join(tmpdir(), 'geo-drill-test-'));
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
async function clickText(text, selector = 'button') { const ok = await evaluate(`(()=>{const n=[...document.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.textContent.trim().includes(${JSON.stringify(text)}));if(!n)return false;n.click();return true;})()`); if (!ok) throw new Error('missing ' + text); await sleep(260); }
async function shot(path) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(path, Buffer.from(r.data, 'base64')); }
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Page.navigate', { url: fileUrl }); await sleep(1800);
  console.log('HOME', await evaluate(`document.body.innerText.includes('GeoLearn')`));
  await shot('D:/AI设计/geo-drill/release/home.png');
  await clickText('专项练习');
  await sleep(300);
  console.log('SETUP', await evaluate(`document.body.innerText.includes('选择领域')`));
  await clickText('10 题');
  console.log('COUNT_TEXT', await evaluate(`document.querySelector('.setup-footer strong')?.textContent || ''`));
  await clickText('开始答题'); await sleep(300);
  console.log('QUIZ', await evaluate(`Boolean(document.querySelector('.question-card'))`));
  console.log('STEM_FONT', await evaluate(`getComputedStyle(document.querySelector('.question-stem')).fontSize`));
  await evaluate(`document.querySelector('.qb-sheet-btn')?.click()`); await sleep(200);
  console.log('SHEET', await evaluate(`document.querySelectorAll('.answer-cell').length`));
  await shot('D:/AI设计/geo-drill/release/answer-sheet.png');
  await evaluate(`document.querySelector('.sheet-foot .btn-primary')?.click()`); await sleep(150);
  console.log('UNANSWERED_CONFIRM', await evaluate(`(document.querySelector('.confirm-modal p')?.textContent || '').includes('未作答')`));
  await clickText('继续答题');
  await shot('D:/AI设计/geo-drill/release/quiz.png');
  for (let i = 0; i < 10; i += 1) {
    const answered = await evaluate(`Boolean(document.querySelector('.option.correct, .option.wrong, .cloze-result'))`);
    if (!answered) {
      const clicked = await evaluate(`(()=>{const n=document.querySelector('.option');if(!n)return false;n.click();return true;})()`);
      if (!clicked) throw new Error('option missing');
      await sleep(160);
    }
    if (i === 0) await shot('D:/AI设计/geo-drill/release/quiz-answered.png');
    await clickText(i === 9 ? '交卷' : '下一题');
    if (i === 9) { await sleep(150); await clickText('确认交卷'); }
  }
  console.log('RESULT', await evaluate(`document.body.innerText.includes('领域正确率') && document.body.innerText.includes('学情建议')`));
  await shot('D:/AI设计/geo-drill/release/result.png');
  await clickText('回到首页');
  await clickText('外业操作盲盒'); await sleep(300);
  console.log('BLINDBOX', await evaluate(`Boolean(document.querySelector('.case-panel')) && document.body.innerText.includes('盲盒')`));
  await shot('D:/AI设计/geo-drill/release/blindbox.png');
  const errors = events.filter((event) => event.method === 'Runtime.exceptionThrown' || (event.method === 'Log.entryAdded' && ['error', 'warning'].includes(event.params?.entry?.level)));
  console.log('CONSOLE_ERRORS', errors.length);
  for (const item of errors.slice(0, 4)) console.log(JSON.stringify(item.params).slice(0, 600));
} catch (error) { console.error('TEST_FAILED', error.message); process.exitCode = 1; } finally { ws.close(); chrome.kill(); await sleep(300); await rm(profile, { recursive: true, force: true }).catch(() => {}); }
