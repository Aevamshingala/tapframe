// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { lockScroll, MOBILE_QUERY, unlockScroll } from './mobile.js';

const html = () => document.documentElement.style;
const body = () => document.body.style;
const prop = (s: CSSStyleDeclaration, name: string) => [
  s.getPropertyValue(name),
  s.getPropertyPriority(name),
];
const overflow = (s: CSSStyleDeclaration) => prop(s, 'overflow');
const anchor = (s: CSSStyleDeclaration) => prop(s, 'overflow-anchor');

afterEach(() => {
  for (const s of [html(), body()]) {
    s.removeProperty('overflow');
    s.removeProperty('overflow-anchor');
  }
});

describe('phone/tablet mode (M3.1)', () => {
  it('is a coarse pointer on a viewport at most 600 px wide (spec)', () => {
    expect(MOBILE_QUERY).toBe('(pointer: coarse) and (max-width: 600px)');
  });

  it('lockScroll hides overflow and turns off scroll anchoring on <html> and <body> (important); unlock removes both', () => {
    lockScroll(document);
    for (const s of [html(), body()]) {
      expect(overflow(s)).toEqual(['hidden', 'important']);
      expect(anchor(s)).toEqual(['none', 'important']);
    }
    unlockScroll(document);
    for (const s of [html(), body()]) {
      expect(s.getPropertyValue('overflow')).toBe('');
      expect(s.getPropertyValue('overflow-anchor')).toBe('');
    }
  });

  it("restores the page's own inline values and priorities exactly", () => {
    html().setProperty('overflow', 'scroll');
    body().setProperty('overflow', 'auto', 'important');
    html().setProperty('overflow-anchor', 'auto', 'important');
    lockScroll(document);
    unlockScroll(document);
    expect(overflow(html())).toEqual(['scroll', '']);
    expect(overflow(body())).toEqual(['auto', 'important']);
    expect(anchor(html())).toEqual(['auto', 'important']);
    expect(anchor(body())).toEqual(['', '']);
  });

  it('is counted: only the last unlock restores; extra unlocks do nothing', () => {
    html().setProperty('overflow', 'scroll');
    lockScroll(document);
    lockScroll(document);
    unlockScroll(document);
    expect(overflow(html())).toEqual(['hidden', 'important']);
    unlockScroll(document);
    expect(overflow(html())).toEqual(['scroll', '']);
    html().setProperty('overflow', 'clip');
    unlockScroll(document);
    expect(overflow(html())).toEqual(['clip', '']);
  });
});
