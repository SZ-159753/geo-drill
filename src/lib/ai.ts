import type { Question } from '../data/types';
import type { SessionAnalysis } from './analysis';

export interface AIConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const AI_KEY = 'geo-drill-ai-config';
export const DEFAULT_AI: AIConfig = { enabled: false, baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat' };

export function loadAIConfig(): AIConfig {
  try {
    const raw = localStorage.getItem(AI_KEY);
    return raw ? { ...DEFAULT_AI, ...(JSON.parse(raw) as Partial<AIConfig>) } : DEFAULT_AI;
  } catch {
    return DEFAULT_AI;
  }
}

export function saveAIConfig(config: AIConfig) {
  localStorage.setItem(AI_KEY, JSON.stringify(config));
}

function extractJson(text: string) {
  const direct = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(direct); } catch {}
  const array = text.match(/\[[\s\S]*\]/);
  if (array) { try { return JSON.parse(array[0]); } catch {} }
  const object = text.match(/\{[\s\S]*\}/);
  if (object) { try { return JSON.parse(object[0]); } catch {} }
  return null;
}

async function chat(config: AIConfig, system: string, user: string) {
  if (!config.enabled || !config.baseUrl || !config.apiKey || !config.model) {
    throw new Error('AI 未启用或配置不完整');
  }
  const endpoint = config.baseUrl.replace(/\/+$/, '').endsWith('/chat/completions')
    ? config.baseUrl.replace(/\/+$/, '')
    : `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.25,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`模型接口返回 ${response.status}`);
    const data = await response.json();
    return String(data?.choices?.[0]?.message?.content ?? '');
  } finally {
    clearTimeout(timer);
  }
}

export async function generateAIQuestions(config: AIConfig, text: string, count: number): Promise<Question[]> {
  const system = '你是地学课程出题助手。只根据给定原文出题，禁止补充原文没有的数字或事实。返回 JSON 数组，不要 Markdown。';
  const user = `从下面的地学资料中生成 ${count} 道挖空题。每题必须：
1) 选一个原文关键术语挖空，用 ____ 代替；
2) answer 只写被挖空的术语；
3) sourceQuote 必须逐字引用包含答案的原文句子；
4) explanation 结合原文解释。
返回格式：[{"stem":"...____...","answer":"...","explanation":"...","sourceQuote":"...","topic":"..."}]。
原文：
${text.slice(0, 14000)}`;
  const content = await chat(config, system, user);
  const parsed = extractJson(content);
  if (!Array.isArray(parsed)) throw new Error('模型未返回可解析的题目 JSON');
  return parsed.slice(0, count).map((item: any, index: number): Question => ({
    id: `ai-import-${Date.now()}-${index}`,
    category: 'knowledge',
    domain: 'general',
    topic: String(item.topic || '导入资料 · AI 挖空'),
    type: 'cloze',
    difficulty: 2,
    stem: String(item.stem || ''),
    answerText: [String(item.answer || '')],
    explanation: String(item.explanation || ''),
    source: '导入资料 · AI 生成',
    sourceQuote: String(item.sourceQuote || ''),
    tags: ['AI出题', '导入资料', String(item.topic || '综合')],
    imported: true,
  })).filter((item) => item.stem && item.answerText?.[0]);
}

export async function generateAIAdvice(config: AIConfig, analysis: SessionAnalysis): Promise<string[]> {
  const system = '你是地学课程助教。只根据给出的测验统计提出具体复习建议，不要编造未出现的知识点。返回 JSON 数组字符串。';
  const user = `测验统计：${JSON.stringify({
    total: analysis.total,
    correct: analysis.correct,
    accuracy: analysis.accuracy,
    byDomain: analysis.byDomain,
    weakTags: analysis.weakTags,
    wrongTopics: analysis.wrong.map((item) => item.question.topic),
  })}\n请返回 3-5 条中文建议，格式：["...","..."]。每条都要指出具体薄弱点和下一步动作。`;
  const content = await chat(config, system, user);
  const parsed = extractJson(content);
  if (Array.isArray(parsed)) return parsed.map(String).slice(0, 5);
  throw new Error('模型未返回可解析的学情建议');
}
