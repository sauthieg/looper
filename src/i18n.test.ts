// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

// The module reads the language when it loads: here it is asked for in the address.
vi.stubGlobal('location', { search: '?lang=fr' });
vi.stubGlobal('navigator', { languages: ['en-US'], language: 'en-US' });
vi.stubGlobal('document', { documentElement: { lang: '' } });
const { chooseLanguage, language, t } = await import('./i18n');

describe('chooseLanguage', () => {
  it('takes the first known language the browser offers', () => {
    expect(chooseLanguage(null, ['fr-FR', 'en'])).toBe('fr');
    expect(chooseLanguage(null, ['en-US', 'fr'])).toBe('en');
    expect(chooseLanguage(null, ['de', 'fr-CA'])).toBe('fr');
  });

  it('falls back to English when no preferred language is known', () => {
    expect(chooseLanguage(null, ['de', 'ja'])).toBe('en');
    expect(chooseLanguage(null, [])).toBe('en');
  });

  it('lets an explicit request win, unless it is unknown', () => {
    expect(chooseLanguage('en', ['fr'])).toBe('en');
    expect(chooseLanguage('xx', ['fr'])).toBe('fr');
  });
});

describe('texts', () => {
  it('are in French when French is chosen', () => {
    expect(language).toBe('fr');
    expect(t.settings).toBe('Réglages');
    expect(t.stages.belt.name).toBe('Le tapis');
    expect(t.hudPicks(3, 5)).toBe('Coups 3 (objectif 5)');
  });
});
