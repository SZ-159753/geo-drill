import type { AnswerRecord, Domain, Question, Session } from '../data/types';
import { DOMAIN_LABELS } from '../data/types';

export function normalizeAnswer(value: string) {
  return value
    .toLowerCase()
    .replace(/[\s，。；、,.!?！？:：'"“”‘’()（）_\-]/g, '')
    .trim();
}

export function isClozeCorrect(question: Question, text: string) {
  const answer = normalizeAnswer(text);
  if (!answer) return false;
  return (question.answerText ?? []).some((item) => {
    const expected = normalizeAnswer(item);
    return answer === expected || answer.includes(expected) || expected.includes(answer);
  });
}

export interface AnalysisRow {
  key: string;
  label: string;
  total: number;
  correct: number;
  accuracy: number;
}

export interface SessionAnalysis {
  total: number;
  correct: number;
  accuracy: number;
  seconds: number;
  byDomain: AnalysisRow[];
  byTopic: AnalysisRow[];
  weakTags: AnalysisRow[];
  wrong: Array<{ question: Question; answer: AnswerRecord }>;
}

export function analyzeSession(session: Session): SessionAnalysis {
  const questionMap = new Map(session.questions.map((question) => [question.id, question]));
  const total = session.questions.length;
  const correct = session.answers.filter((answer) => answer.correct).length;
  const seconds = session.answers.reduce((sum, answer) => sum + answer.seconds, 0);
  const domains = new Map<Domain, { total: number; correct: number }>();
  const topics = new Map<string, { total: number; correct: number }>();
  const tags = new Map<string, { total: number; correct: number }>();

  for (const answer of session.answers) {
    const question = questionMap.get(answer.questionId);
    if (!question) continue;
    const domainRow = domains.get(question.domain) ?? { total: 0, correct: 0 };
    domainRow.total += 1;
    if (answer.correct) domainRow.correct += 1;
    domains.set(question.domain, domainRow);
    const topicRow = topics.get(question.topic) ?? { total: 0, correct: 0 };
    topicRow.total += 1;
    if (answer.correct) topicRow.correct += 1;
    topics.set(question.topic, topicRow);
    for (const tag of question.tags.slice(0, 4)) {
      const tagRow = tags.get(tag) ?? { total: 0, correct: 0 };
      tagRow.total += 1;
      if (answer.correct) tagRow.correct += 1;
      tags.set(tag, tagRow);
    }
  }

  const toRows = <K extends string>(map: Map<K, { total: number; correct: number }>, labels?: Record<string, string>) => Array.from(map.entries())
    .map(([key, row]) => ({ key, label: labels?.[key] ?? key, total: row.total, correct: row.correct, accuracy: row.total ? Math.round((row.correct / row.total) * 100) : 0 }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);

  const wrong = session.answers
    .filter((answer) => !answer.correct)
    .map((answer) => ({ question: questionMap.get(answer.questionId), answer }))
    .filter((item): item is { question: Question; answer: AnswerRecord } => Boolean(item.question));

  return {
    total,
    correct,
    accuracy: total ? Math.round((correct / total) * 100) : 0,
    seconds,
    byDomain: toRows(domains, DOMAIN_LABELS),
    byTopic: toRows(topics).slice(0, 8),
    weakTags: toRows(tags).filter((row) => row.accuracy < 75 && row.total > 0).slice(0, 8),
    wrong,
  };
}

export function localStudyAdvice(analysis: SessionAnalysis) {
  const advice: string[] = [];
  const weakDomains = analysis.byDomain.filter((row) => row.accuracy < 75);
  for (const row of weakDomains.slice(0, 3)) {
    if (row.key === 'magnetic') advice.push('磁法：优先复习日变站选址、H0 曲线判读、探头 N 朝北与重复观测。');
    else if (row.key === 'electrical') advice.push('电法：先过一遍 AB/MN 接线、接地电阻 <200 kΩ、自然电位与供电稳定性。');
    else if (row.key === 'gravity') advice.push('重力：重点练调平空程、松锁/锁紧顺序、消回差和高度序列异常点复核。');
    else if (row.key === 'seismic') advice.push('地震：回看检波器耦合、排列几何、滚泡点和 SPS 部署文件。');
    else if (row.key === 'ai') advice.push('AI+科研：复习“规则引擎算事实、模型做解释、结论带证据链、过程可复现”。');
    else advice.push(`${row.label}：正确率 ${row.accuracy}%，建议先回看错题的原始记录和操作顺序。`);
  }
  const weakTags = analysis.weakTags.map((row) => row.label).slice(0, 5);
  if (weakTags.length) advice.push(`高频薄弱标签：${weakTags.join('、')}。下一轮建议只练这些标签对应的题。`);
  if (!advice.length) advice.push('本次掌握得比较稳。建议隔天用“随机盲盒”再测一次，避免只记住题目顺序。');
  return advice;
}

export function formatSeconds(seconds: number) {
  if (seconds < 60) return `${seconds} 秒`;
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
