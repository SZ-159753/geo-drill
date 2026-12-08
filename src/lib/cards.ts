import type { KnowledgeCard } from '../data/types';

export type CardResult = 'known' | 'fuzzy' | 'unknown';

export interface CardProgress {
  stage: number;
  nextReviewAt: number;
  lastResult: CardResult;
  reviewedAt: number;
}

export type CardProgressMap = Record<string, CardProgress>;

const CARD_KEY = 'geo-drill-card-progress';
const DAY = 86_400_000;
const INTERVALS = [1, 3, 7, 15, 30];

export function loadCardProgress(): CardProgressMap {
  try {
    const raw = localStorage.getItem(CARD_KEY);
    return raw ? (JSON.parse(raw) as CardProgressMap) : {};
  } catch {
    return {};
  }
}

export function saveCardProgress(progress: CardProgressMap) {
  localStorage.setItem(CARD_KEY, JSON.stringify(progress));
}

export function applyCardResult(progress: CardProgressMap, cardId: string, result: CardResult): CardProgressMap {
  const current = progress[cardId];
  const currentStage = current?.stage ?? 0;
  const nextStage = result === 'known' ? Math.min(4, currentStage + 1) : result === 'fuzzy' ? Math.max(0, currentStage - 1) : 0;
  const days = result === 'known' ? INTERVALS[nextStage] : 1;
  const next: CardProgressMap = {
    ...progress,
    [cardId]: {
      stage: nextStage,
      nextReviewAt: Date.now() + days * DAY,
      lastResult: result,
      reviewedAt: Date.now(),
    },
  };
  saveCardProgress(next);
  return next;
}

export function dueCards(cards: KnowledgeCard[], progress: CardProgressMap, now = Date.now()) {
  return cards.filter((card) => {
    const record = progress[card.id];
    return !record || record.nextReviewAt <= now;
  });
}

export function cardMastery(cards: KnowledgeCard[], progress: CardProgressMap) {
  const mastered = cards.filter((card) => (progress[card.id]?.stage ?? 0) >= 1).length;
  const reviewed = cards.filter((card) => Boolean(progress[card.id])).length;
  return { mastered, reviewed, total: cards.length };
}

export function dueLabel(timestamp?: number) {
  if (!timestamp) return '未复习';
  const days = Math.max(0, Math.ceil((timestamp - Date.now()) / DAY));
  return days <= 0 ? '今天' : `${days} 天后`;
}
