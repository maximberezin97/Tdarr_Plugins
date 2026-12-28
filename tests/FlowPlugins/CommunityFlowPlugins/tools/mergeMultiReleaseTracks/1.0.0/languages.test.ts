import {
  languageRank,
  normalizeLanguage,
  normalizeLanguageToken,
  parseLanguagePriority,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/languages';

describe('normalizeLanguage', () => {
  it.each([
    ['fre', 'fr'], ['fra', 'fr'], ['fr', 'fr'],
    ['ger', 'de'], ['deu', 'de'],
    ['chi', 'zh'], ['zho', 'zh'],
    ['eng', 'en'], ['ENG', 'en'], [' eng ', 'en'],
    ['spa', 'es'], ['jpn', 'ja'],
  ])('maps legacy %s to %s', (input, expected) => {
    expect(normalizeLanguage(input, null)).toBe(expected);
  });

  it.each([undefined, null, '', 'und', 'UND', 'mis', 'zxx', 'mul'])('treats %p as und', (input) => {
    expect(normalizeLanguage(input, null)).toBe('und');
    expect(normalizeLanguage(input, undefined)).toBe('und');
  });

  it('keeps unlisted three-letter codes as their own key', () => {
    expect(normalizeLanguage('haw', null)).toBe('haw');
  });

  it('prefers the IETF tag over the legacy code', () => {
    expect(normalizeLanguage('spa', 'es-419')).toBe('es-419');
    expect(normalizeLanguage('eng', 'en-GB')).toBe('en');
  });

  it('keeps region only for pt and es', () => {
    expect(normalizeLanguage(null, 'pt-BR')).toBe('pt-br');
    expect(normalizeLanguage(null, 'pt-PT')).toBe('pt-pt');
    expect(normalizeLanguage(null, 'pt')).toBe('pt');
    expect(normalizeLanguage(null, 'es-ES')).toBe('es-es');
    expect(normalizeLanguage(null, 'fr-CA')).toBe('fr');
    expect(normalizeLanguage(null, 'en-US')).toBe('en');
  });

  it('keeps the script for zh and infers it from region', () => {
    expect(normalizeLanguage(null, 'zh-Hans')).toBe('zh-hans');
    expect(normalizeLanguage(null, 'zh-Hant-TW')).toBe('zh-hant');
    expect(normalizeLanguage(null, 'zh-TW')).toBe('zh-hant');
    expect(normalizeLanguage(null, 'zh-CN')).toBe('zh-hans');
    expect(normalizeLanguage(null, 'zh')).toBe('zh');
    expect(normalizeLanguage('chi', null)).toBe('zh');
  });

  it('treats an und IETF tag as und even if the legacy code is set', () => {
    expect(normalizeLanguage('eng', 'und')).toBe('und');
  });
});

describe('priority list', () => {
  it('normalises tokens with the same rules', () => {
    expect(normalizeLanguageToken('fre')).toBe('fr');
    expect(normalizeLanguageToken('pt-BR')).toBe('pt-br');
  });

  it('parses, dedupes and drops und/blank', () => {
    expect(parseLanguagePriority('eng, fre ,,und, en, spa')).toEqual(['en', 'fr', 'es']);
    expect(parseLanguagePriority('')).toEqual([]);
  });

  it('ranks exact, then primary subtag, then unlisted last', () => {
    const list = ['en', 'pt', 'fr'];
    expect(languageRank('en', list)).toBe(0);
    expect(languageRank('pt-br', list)).toBe(1);
    expect(languageRank('fr', list)).toBe(2);
    expect(languageRank('de', list)).toBe(3);
    expect(languageRank('pt-br', ['pt-br', 'pt'])).toBe(0);
  });
});
