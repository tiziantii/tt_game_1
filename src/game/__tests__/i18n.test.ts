import { afterEach, describe, expect, it } from 'vitest';
import { ALLIES, ROLES } from '../allies';
import { ENEMIES } from '../enemies';
import { HEROES } from '../heroes';
import { DEFAULT_LANG, LANGUAGES, setLang, t } from '../i18n';
import { ITEMS, RARITIES } from '../items';
import { UPGRADES } from '../meta';
import { TRAITS } from '../traits';
import { WEAPON_TYPES } from '../weapons';

// Sprachen: Englisch ist Standard, und jede Sprache hat alle Texte.

/** Alle Schlüssel, die aus den Spieldaten gebildet werden. */
function dataKeys(): string[] {
  return [
    ...ALLIES.flatMap((a) => [`ally.${a.id}.name`, `ally.${a.id}.text`]),
    ...Object.keys(ENEMIES).flatMap((id) => [`enemy.${id}.name`, `enemy.${id}.text`]),
    ...HEROES.flatMap((h) => [
      ...['name', 'title', 'aura', 'auraText', 'special', 'specialText'].map((f) => `hero.${h.id}.${f}`),
      ...h.perks.flatMap((p) => [`perk.${h.id}.${p.id}.name`, `perk.${h.id}.${p.id}.text`]),
    ]),
    ...ITEMS.flatMap((i) => [`item.${i.id}.name`, `item.${i.id}.text`]),
    ...RARITIES.map((r) => `rarity.${r}`),
    ...TRAITS.flatMap((tr) => [`family.${tr.family}`, `trait.${tr.family}.text`, `trait.${tr.family}.short`]),
    ...ROLES.flatMap((r) => [`role.${r}`, `role.${r}.rule`, `roletrait.${r}.text`, `roletrait.${r}.short`]),
    ...UPGRADES.flatMap((u) => [`upgrade.${u.id}.name`, `upgrade.${u.id}.text`]),
    ...WEAPON_TYPES.flatMap((w) => [`weapon.${w.id}`, `weapon.kind.${w.kind}`]),
  ];
}

describe('Sprachen', () => {
  afterEach(() => setLang(DEFAULT_LANG));

  it('Englisch ist Standard', () => {
    expect(DEFAULT_LANG).toBe('en');
    expect(t('game.title')).toBe('Campfire Heroes');
  });

  it('jede Sprache hat einen Text für alle Spieldaten', () => {
    for (const lang of Object.values(LANGUAGES)) {
      for (const key of dataKeys()) expect(lang.dict[key], key).toBeTruthy();
    }
  });

  it('alle Sprachen haben dieselben Schlüssel', () => {
    const en = Object.keys(LANGUAGES.en.dict).sort();
    for (const lang of Object.values(LANGUAGES)) expect(Object.keys(lang.dict).sort()).toEqual(en);
  });

  it('Platzhalter werden ersetzt, auch auf Deutsch', () => {
    expect(t('hud.wave', { n: 3, total: 20 })).toBe('Wave 3/20');
    setLang('de');
    expect(t('hud.wave', { n: 3, total: 20 })).toBe('Welle 3/20');
    expect(t('game.title')).toBe('Lagerfeuer-Helden');
  });

  it('unbekannte Texte zeigen den Schlüssel statt abzustürzen', () => {
    expect(t('gibt.es.nicht')).toBe('gibt.es.nicht');
  });
});
