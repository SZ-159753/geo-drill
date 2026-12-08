import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve('.');
const dist = join(root, 'dist');
const release = join(root, 'release');
const [html, js, css] = await Promise.all([
  readFile(join(dist, 'index.html'), 'utf8'),
  readFile(join(dist, 'assets', 'app.js'), 'utf8'),
  readFile(join(dist, 'assets', 'style.css'), 'utf8'),
]);
const cssTag = /<link\s+rel="stylesheet"[^>]*>/i;
const jsTag = /<script\s+type="module"[^>]*><\/script>/i;
if (!cssTag.test(html) || !jsTag.test(html)) throw new Error('unexpected dist/index.html');
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const inline = html
  .replace(cssTag, () => `<style>\n${css}\n</style>`)
  .replace(jsTag, () => `<script type="module">\n${safeJs}\n</script>`)
  .replace(/<\/head>/i, () => '  <meta name="offline-single-file" content="true" />\n</head>');
await mkdir(release, { recursive: true });
const out = join(release, '地学题场_单文件版.html');
await writeFile(out, inline, 'utf8');
console.log('standalone:', out);
console.log('bytes:', Buffer.byteLength(inline, 'utf8'));
