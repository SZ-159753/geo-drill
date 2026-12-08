import { describe, expect, it } from 'vitest';
import { KNOWLEDGE_QUESTIONS, shuffleQuestionOptions } from './index';

describe('option shuffling', () => {
  it('preserves the correct option text and distributes the answer across A-D', () => {
    const counts = [0, 0, 0, 0];
    for (let round = 0; round < 200; round += 1) {
      for (const question of KNOWLEDGE_QUESTIONS) {
        if (!question.options || typeof question.answer !== 'number') continue;
        const correctText = question.options[question.answer];
        const shuffled = shuffleQuestionOptions(question);
        expect(shuffled.options?.[shuffled.answer ?? 0]).toBe(correctText);
        counts[shuffled.answer ?? 0] += 1;
      }
    }
    expect(counts.every((count) => count > 100)).toBe(true);
  });
});
