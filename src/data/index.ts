import type { Category, Domain, Question } from './types';
import { KNOWLEDGE_QUESTIONS } from './knowledge';
import { OPERATION_QUESTIONS } from './operation';
import { KNOWLEDGE_CARDS } from './cards';
import { FORMULAS } from './formulas';

export * from './types';
export { FORMULAS, KNOWLEDGE_CARDS, KNOWLEDGE_QUESTIONS, OPERATION_QUESTIONS };
export type { FormulaCard } from './formulas';

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickQuestions(category: Category, domain: Domain | 'all', count: number, blindbox = false): Question[] {
  const pool = category === 'knowledge' ? KNOWLEDGE_QUESTIONS : OPERATION_QUESTIONS;
  const filtered = domain === 'all' ? pool : pool.filter((question) => question.domain === domain);
  const expanded = blindbox && category === 'operation'
    ? [...filtered, ...shuffle(pool.filter((question) => question.domain !== 'general')).slice(0, Math.max(0, count - filtered.length))]
    : filtered;
  return shuffle(expanded).slice(0, Math.min(count, expanded.length));
}

export function shuffleQuestionOptions(question: Question): Question {
  if (!question.options || question.options.length < 2 || typeof question.answer !== 'number') return question;
  const order = shuffle(question.options.map((_, index) => index));
  return {
    ...question,
    options: order.map((index) => question.options![index]),
    answer: order.indexOf(question.answer),
  };
}

export function questionStats() {
  return {
    knowledge: KNOWLEDGE_QUESTIONS.length,
    operation: OPERATION_QUESTIONS.length,
    total: KNOWLEDGE_QUESTIONS.length + OPERATION_QUESTIONS.length,
  };
}
