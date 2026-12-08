import type { Domain, KnowledgeCard, Question } from '../data/types';
import { extractPdfPages } from './pdf';
import { readZipTextEntries } from './zip';

export interface ParsedSection {
  ref: string;
  text: string;
}

export type ParsedKind = 'docx' | 'pptx' | 'pdf' | 'text' | 'html' | 'data' | 'rtf' | 'epub' | 'odt';

export interface ParsedDocument {
  fileName: string;
  kind: ParsedKind;
  sections: ParsedSection[];
  rawLength: number;
}

const DOMAIN_TERMS: Array<{ domain: Domain; words: string[] }> = [
  { domain: 'geology', words: ['地质', '岩层', '褶皱', '断层', '矿物', '不整合', '产状', '地层'] },
  { domain: 'earth', words: ['地球科学', '板块', '地幔', '地核', '地磁场', '大地水准面', '震源', '热流'] },
  { domain: 'magnetic', words: ['磁法', '磁力仪', '日变站', '探头', '磁异常', '磁化率', '剩磁', 'nT'] },
  { domain: 'electrical', words: ['电阻率', '电极', '接地', '自然电位', '供电', '激电', '视电阻率', 'AB/MN'] },
  { domain: 'electromagnetic', words: ['电磁法', '探地雷达', 'GPR', '瞬变电磁', 'TEM', '大地电磁', 'MT', 'CSAMT', '天线', '介电常数'] },
  { domain: 'gravity', words: ['重力', '重力仪', '调平', '布格改正', '自由空气', '仪器漂移', 'µGal'] },
  { domain: 'seismic', words: ['地震', '检波器', '炮点', '排列', 'SPS', '同相轴', '反射系数', '动校正'] },
  { domain: 'petrophysics', words: ['孔隙度', '渗透率', '测井', '自然伽马', '声波时差', '岩石物理'] },
  { domain: 'engineering', words: ['工程物探', '岩土', '管线', '空洞', '渗漏', '地基', '城市地质', '无损检测'] },
  { domain: 'data', words: ['预处理', '反演', '坐标系', '正则化', '不确定性', '高程基准', '滤波'] },
  { domain: 'ai', words: ['AI', '大模型', '知识库', 'RAG', '可复现', '证据链'] },
];

const GLOSSARY = [
  '日变站', '质子磁力仪', '探头N标记', 'GPS锁定', 'SD卡', '自动调谐', '单点采样同步', '采样间隔', '重复观测',
  '供电电极', '测量电极', '接地电阻', '自然电位', '视电阻率', '供电电流', '电池电压', '激电效应', '极化率',
  '调平腿', '锁紧杆', '读数盘', '空程', '回差', '固体潮', '垂向重力梯度', '自由空气改正', '布格改正', '仪器漂移',
  '检波器耦合', '排列几何', '滚泡点', '部署文件', '记录长度', '同相轴', '信噪比', '声阻抗', '动校正',
  '探地雷达', '天线频率', '介电常数', '瞬变电磁', '大地电磁', 'CSAMT', '二次场', '发射线圈',
  '工程物探', '地下管线', '空洞', '渗漏通道', '剪切波速度', '多道面波',
  '孔隙度', '渗透率', '自然伽马', '声波时差',
  '比色皿', '空白调零', '标准曲线', '吸光度', '探头衰减', '触发方式', '时基',
  '班报', '点号', '数据追溯', '质量控制', '证据链', '随机种子', '可复现', '规则引擎',
];

const TEXT_EXTENSIONS = ['.txt', '.md', '.log', '.tex', '.yaml', '.yml'];
const DATA_EXTENSIONS = ['.csv', '.tsv'];
const MAX_FILE_SIZE = 60 * 1024 * 1024;

export function formatKindLabel(kind: ParsedKind) {
  if (kind === 'pdf') return 'PDF';
  if (kind === 'pptx') return 'PPT';
  if (kind === 'docx') return 'Word';
  if (kind === 'html') return '网页';
  if (kind === 'data') return '数据文本';
  if (kind === 'rtf') return 'RTF';
  if (kind === 'epub') return 'EPUB';
  if (kind === 'odt') return 'ODT';
  return '文本';
}

function normalize(text: string) {
  return text.replace(/\s+/g, ' ').replace(/\u00a0/g, ' ').trim();
}

function detectDomain(text: string): Domain {
  let best: { domain: Domain; score: number } = { domain: 'general', score: 0 };
  for (const group of DOMAIN_TERMS) {
    const score = group.words.reduce((sum, word) => sum + (text.includes(word) ? word.length : 0), 0);
    if (score > best.score) best = { domain: group.domain, score };
  }
  return best.domain;
}

async function readTextSmart(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

function chunkLongText(text: string, size = 900) {
  const sentences = text.split(/(?<=[。！？!?；;])\s*/).map(normalize).filter(Boolean);
  if (sentences.length <= 1) return [normalize(text)];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > size) {
      chunks.push(current);
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function sectionsFromPlainText(text: string, refPrefix = '段') {
  const paragraphs = text.split(/\n\s*\n/).map(normalize).filter((item) => item.length >= 10);
  const source = paragraphs.length ? paragraphs : [text];
  const expanded = source.flatMap((item) => chunkLongText(item)).filter((item) => item.length >= 10);
  return expanded.map((item, index) => ({ ref: `第 ${index + 1} ${refPrefix}`, text: item }));
}

function sectionsFromHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript,svg').forEach((node) => node.remove());
  const blocks = Array.from(doc.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,td,th'))
    .map((node) => normalize(node.textContent ?? ''))
    .filter((text) => text.length >= 10);
  const texts = blocks.length ? blocks : chunkLongText(normalize(doc.body?.textContent ?? '')).filter((text) => text.length >= 10);
  return texts.map((text, index) => ({ ref: `第 ${index + 1} 段`, text }));
}

function flattenJson(value: unknown, path = '资料', result: string[] = []) {
  if (typeof value === 'string') {
    const text = normalize(value);
    if (text.length >= 6) result.push(`${path}：${text}`);
    return result;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => flattenJson(item, `${path} ${index + 1}`, result));
    return result;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) flattenJson(child, key, result);
  }
  return result;
}

function rtfToText(rtf: string) {
  return rtf
    .replace(/\\u(-?\d+)\??/g, (_, value: string) => String.fromCharCode((Number(value) + 65536) % 65536))
    .replace(/\\par[d]?/gi, '\n')
    .replace(/\\tab/gi, '\t')
    .replace(/\\'[0-9a-f]{2}/gi, ' ')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/\\[^a-z]/gi, '')
    .replace(/[{}]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function parseOfficeText(buffer: ArrayBuffer) {
  const [documentEntry] = await readZipTextEntries(buffer, (name) => name === 'word/document.xml');
  if (!documentEntry) throw new Error('Word 文件结构异常，未找到正文 XML。');
  const doc = new DOMParser().parseFromString(documentEntry.text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Word 正文 XML 解析失败。');
  return Array.from(doc.getElementsByTagName('w:p'))
    .map((paragraph) => normalize(Array.from(paragraph.getElementsByTagName('w:t')).map((node) => node.textContent ?? '').join('')))
    .filter((text) => text.length >= 6);
}

async function parsePptxText(buffer: ArrayBuffer) {
  const slideEntries = (await readZipTextEntries(buffer, (name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)))
    .sort((a, b) => Number(a.name.match(/slide(\d+)\.xml/)?.[1] ?? 0) - Number(b.name.match(/slide(\d+)\.xml/)?.[1] ?? 0));
  const sections: ParsedSection[] = [];
  for (const entry of slideEntries) {
    const doc = new DOMParser().parseFromString(entry.text, 'application/xml');
    const text = normalize(Array.from(doc.getElementsByTagName('a:t')).map((node) => node.textContent ?? '').join(' '));
    if (text.length >= 6) sections.push({ ref: `第 ${sections.length + 1} 页`, text });
  }
  if (!sections.length) throw new Error('PPT 中没有识别到可读文字。请检查是否为图片型幻灯片。');
  return sections;
}

async function parseOdtText(buffer: ArrayBuffer) {
  const [entry] = await readZipTextEntries(buffer, (name) => name === 'content.xml');
  if (!entry) throw new Error('ODT 文件结构异常，未找到 content.xml。');
  const doc = new DOMParser().parseFromString(entry.text, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('text:p'))
    .map((node) => normalize(node.textContent ?? ''))
    .filter((text) => text.length >= 6);
  const headings = Array.from(doc.getElementsByTagName('text:h'))
    .map((node) => normalize(node.textContent ?? ''))
    .filter((text) => text.length >= 2);
  const sections = [...headings, ...paragraphs].map((text, index) => ({ ref: `第 ${index + 1} 段`, text }));
  if (!sections.length) throw new Error('ODT 中没有识别到可读正文。');
  return sections;
}

async function parseEpubText(buffer: ArrayBuffer) {
  const entries = (await readZipTextEntries(buffer, (name) => /\.(xhtml|html|htm)$/i.test(name)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const sections: ParsedSection[] = [];
  for (const entry of entries) {
    const blocks = sectionsFromHtml(entry.text).map((item) => item.text).join(' ');
    if (blocks.length >= 10) sections.push({ ref: `第 ${sections.length + 1} 页`, text: normalize(blocks) });
  }
  if (!sections.length) throw new Error('EPUB 中没有识别到可读正文。');
  return sections;
}

export async function parseStudyFile(file: File): Promise<ParsedDocument> {
  if (file.size > MAX_FILE_SIZE) throw new Error('文件超过 60 MB。请压缩或拆分后再导入。');
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.doc') || lower.endsWith('.ppt')) {
    throw new Error('暂不支持旧版 .doc/.ppt，请另存为 .docx/.pptx，或导出为 PDF 后再导入。');
  }

  if (lower.endsWith('.pdf')) {
    const pages = await extractPdfPages(await file.arrayBuffer());
    return { fileName: file.name, kind: 'pdf', sections: pages.map((page) => ({ ref: `第 ${page.page} 页`, text: page.text })), rawLength: pages.reduce((sum, page) => sum + page.text.length, 0) };
  }

  if (lower.endsWith('.docx')) {
    const paragraphs = await parseOfficeText(await file.arrayBuffer());
    return { fileName: file.name, kind: 'docx', sections: paragraphs.map((text, index) => ({ ref: `第 ${index + 1} 段`, text })), rawLength: paragraphs.join('').length };
  }

  if (lower.endsWith('.pptx')) {
    const sections = await parsePptxText(await file.arrayBuffer());
    return { fileName: file.name, kind: 'pptx', sections, rawLength: sections.reduce((sum, section) => sum + section.text.length, 0) };
  }

  if (lower.endsWith('.odt')) {
    const sections = await parseOdtText(await file.arrayBuffer());
    return { fileName: file.name, kind: 'odt', sections, rawLength: sections.reduce((sum, section) => sum + section.text.length, 0) };
  }

  if (lower.endsWith('.epub')) {
    const sections = await parseEpubText(await file.arrayBuffer());
    return { fileName: file.name, kind: 'epub', sections, rawLength: sections.reduce((sum, section) => sum + section.text.length, 0) };
  }

  const text = await readTextSmart(file);
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.xhtml') || lower.endsWith('.xml')) {
    const sections = sectionsFromHtml(text);
    if (!sections.length) throw new Error('网页中没有识别到可读正文。');
    return { fileName: file.name, kind: 'html', sections, rawLength: text.length };
  }

  if (lower.endsWith('.json')) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { throw new Error('JSON 格式无效，无法解析。'); }
    const values = flattenJson(data);
    const sections = values.map((item, index) => ({ ref: `第 ${index + 1} 条`, text: item }));
    if (!sections.length) throw new Error('JSON 中没有识别到可读文本。');
    return { fileName: file.name, kind: 'data', sections, rawLength: text.length };
  }

  if (lower.endsWith('.rtf')) {
    const sections = sectionsFromPlainText(rtfToText(text));
    if (!sections.length) throw new Error('RTF 中没有识别到可读正文。');
    return { fileName: file.name, kind: 'rtf', sections, rawLength: text.length };
  }

  if (DATA_EXTENSIONS.some((extension) => lower.endsWith(extension))) {
    const lines = text.split(/\r?\n/).map(normalize).filter((line) => line.length >= 4);
    const sections = lines.slice(0, 500).map((line, index) => ({ ref: `第 ${index + 1} 行`, text: line }));
    if (!sections.length) throw new Error('表格文本中没有识别到可读内容。');
    return { fileName: file.name, kind: 'data', sections, rawLength: text.length };
  }

  if (TEXT_EXTENSIONS.some((extension) => lower.endsWith(extension))) {
    const sections = sectionsFromPlainText(text);
    if (!sections.length) throw new Error('文本文件中没有识别到可读正文。');
    return { fileName: file.name, kind: 'text', sections, rawLength: text.length };
  }

  throw new Error('支持 PDF、PPTX、DOCX、ODT、EPUB、HTML/XHTML/XML、TXT、MD、CSV、TSV、JSON、RTF、LOG、TEX、YAML。');
}

function sentenceList(sections: ParsedSection[]) {
  const result: Array<{ ref: string; text: string; sectionText: string }> = [];
  for (const section of sections) {
    const sentences = section.text.split(/\n+|(?<=[。！？!?；;])\s*/).map(normalize).filter((item) => item.length >= 14 && item.length <= 260);
    for (const sentence of sentences) result.push({ ref: section.ref, text: sentence, sectionText: section.text });
  }
  return result;
}

export function generateKnowledgeCards(doc: ParsedDocument): KnowledgeCard[] {
  return doc.sections.slice(0, 40).map((section, index) => {
    const sentences = section.text.split(/\n+|(?<=[。！？!?；;])\s*/).map(normalize).filter(Boolean);
    const titleSource = sentences[0] ?? section.text;
    const title = titleSource.replace(/^[一二三四五六七八九十\d.、\s]+/, '').slice(0, 32) || `${doc.fileName} · ${section.ref}`;
    return {
      id: `import-card-${index + 1}-${Date.now()}`,
      domain: detectDomain(section.text),
      topic: ['pptx', 'pdf', 'epub', 'odt'].includes(doc.kind) ? section.ref : '导入资料',
      title,
      summary: section.text.slice(0, 300),
      points: (sentences.length > 1 ? sentences.slice(0, 5) : [section.text]).map((item) => item.slice(0, 150)),
      source: `${doc.fileName} · ${section.ref}`,
      tags: ['导入资料', formatKindLabel(doc.kind)],
    };
  }).filter((card) => card.summary.length >= 12);
}

export function generateClozeQuestions(doc: ParsedDocument, count = 10): Question[] {
  const sentences = sentenceList(doc.sections);
  const allText = doc.sections.map((section) => section.text).join(' ');
  const termCandidates = Array.from(new Set([
    ...GLOSSARY.filter((term) => allText.includes(term)),
    ...(allText.match(/[A-Z]{2,8}(?:-\d+)?/g) ?? []),
    ...(allText.match(/-?\d+(?:\.\d+)?\s*(?:nT|mGal|µGal|kΩ|Ω·m|mV|V|ms|s|m)/g) ?? []),
  ]));
  const usedSlots = new Set<string>();
  const questions: Question[] = [];

  for (const sentence of sentences) {
    if (questions.length >= count) break;
    const candidates = termCandidates
      .filter((term) => sentence.text.includes(term))
      .sort((a, b) => b.length - a.length);
    for (const term of candidates) {
      if (questions.length >= count) break;
      const slot = `${sentence.ref}::${sentence.text}::${term}`;
      if (usedSlots.has(slot)) continue;
      usedSlots.add(slot);
      const blanked = sentence.text.replace(term, '____');
      questions.push({
        id: `import-${questions.length + 1}-${Date.now()}`,
        category: 'knowledge',
        domain: detectDomain(`${sentence.text} ${doc.fileName}`),
        topic: `${doc.fileName} · 原文挖空`,
        type: 'cloze',
        difficulty: 2,
        stem: `请补全下面这段原文中的空白：\n${blanked}`,
        answerText: [term],
        explanation: `正确答案：${term}。这段内容来自导入资料，请结合原文上下文理解。`,
        source: `${doc.fileName} · ${sentence.ref}`,
        sourceQuote: sentence.text,
        tags: ['导入资料', '原文挖空', term],
        imported: true,
      });
    }
  }

  if (!questions.length) {
    throw new Error('没有识别到足够的术语进行挖空。请导入包含正文文字的 PDF、PPT、Word、网页或文本资料。扫描版 PDF 需先 OCR。');
  }
  return questions;
}