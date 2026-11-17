import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { BIT_QR_GUIDE, GUIDES, guideById } from './guide.js';

describe('guides', () => {
  it('every step has its picture, Hebrew text and a spot inside the picture', () => {
    for (const step of [...BIT_QR_GUIDE.steps, ...GUIDES.flatMap((g) => g.steps)]) {
      expect(existsSync(new URL(`../../public/${step.image}`, import.meta.url))).toBe(true);
      expect(step.title).toMatch(/[א-ת]/);
      expect(step.text).toMatch(/[א-ת]/);
      const { x, y, w, h } = step.spot;
      expect(x - w / 2).toBeGreaterThanOrEqual(0);
      expect(x + w / 2).toBeLessThanOrEqual(100);
      expect(y - h / 2).toBeGreaterThanOrEqual(0);
      expect(y + h / 2).toBeLessThanOrEqual(100);
    }
  });
});

describe('the guides list ("📖 איך משתמשים")', () => {
  it('every guide has an id, a Hebrew title and summary, and steps', () => {
    const ids = new Set();
    for (const g of GUIDES) {
      expect(ids.has(g.id)).toBe(false);
      ids.add(g.id);
      expect(g.title).toMatch(/[א-ת]/);
      expect(g.summary).toMatch(/[א-ת]/);
      expect(g.steps.length).toBeGreaterThan(1);
    }
  });

  it('the "?" on each screen opens a guide that exists (or the list)', () => {
    expect(guideById('modes')?.id).toBe('modes');
    expect(guideById('seats')?.id).toBe('seats');
    expect(guideById('settle')?.id).toBe('settle');
    for (const id of ['open', 'buyins', 'leave', 'bit']) expect(guideById(id)?.id).toBe(id);
    expect(guideById('no-such-guide')).toBeNull();
    expect(guideById(null)).toBeNull();
  });
});
