import { describe, expect, it } from 'vitest';
import { Battle } from '../combat';
import { heroById } from '../heroes';
import { RARITIES, emptyModifiers } from '../items';
import { emptyMeta, isHeroUnlocked, unlockHero } from '../meta';
import { seededRng } from '../rng';
import { Run } from '../run';
import { heroAttack } from '../stats';
import { DAMAGE_BONUS_RANGE, EXTRA_BONUSES, WEAPON_TYPES, rollWeapon, weaponAttack, weaponLines } from '../weapons';

// Waffen für den Helden und Helden freischalten.

describe('Waffen', () => {
  it('Bonus-Schaden liegt immer in der Spanne der Seltenheit', () => {
    const rng = seededRng(1);
    for (const rarity of RARITIES) {
      for (let i = 0; i < 200; i++) {
        const w = rollWeapon(rarity, rng);
        const [lo, hi] = DAMAGE_BONUS_RANGE[rarity];
        expect(w.bonuses[0].stat).toBe('damage');
        expect(w.bonuses[0].value).toBeGreaterThanOrEqual(lo);
        expect(w.bonuses[0].value).toBeLessThanOrEqual(hi);
        expect(w.bonuses).toHaveLength(1 + EXTRA_BONUSES[rarity]);
        expect(new Set(w.bonuses.map((b) => b.stat)).size).toBe(w.bonuses.length);
      }
    }
  });

  it('hohe Bonus-Werte sind selten', () => {
    const rng = seededRng(2);
    const [lo, hi] = DAMAGE_BONUS_RANGE.legendaer;
    const values = Array.from({ length: 2000 }, () => rollWeapon('legendaer', rng).bonuses[0].value);
    const top = values.filter((v) => v > lo + (hi - lo) * 0.8).length;
    const bottom = values.filter((v) => v < lo + (hi - lo) * 0.2).length;
    expect(top).toBeLessThan(bottom / 2);
  });

  it('es gibt Nahkampf, Fernkampf und Zauber', () => {
    expect(new Set(WEAPON_TYPES.map((w) => w.kind))).toEqual(new Set(['nahkampf', 'fernkampf', 'zauber']));
    const sword = weaponAttack({ typeId: 'schwert', rarity: 'gewoehnlich', bonuses: [{ stat: 'damage', value: 0 }] });
    const bow = weaponAttack({ typeId: 'bogen', rarity: 'gewoehnlich', bonuses: [{ stat: 'damage', value: 0 }] });
    expect(bow.range).toBeGreaterThan(sword.range);
    expect(sword.damage).toBeGreaterThan(bow.damage);
  });

  it('seltenere Waffen sind stärker', () => {
    const base = { typeId: 'schwert', bonuses: [{ stat: 'damage' as const, value: 0 }] };
    expect(weaponAttack({ ...base, rarity: 'legendaer' }).damage).toBeGreaterThan(weaponAttack({ ...base, rarity: 'gewoehnlich' }).damage);
  });

  it('die Waffe ändert, wie der Held angreift, und zeigt ihre Werte als Text', () => {
    const hero = heroById('waldlaeuferin');
    const staff = rollWeapon('selten', seededRng(3), 'zauberstab');
    expect(heroAttack(hero, null, emptyModifiers()).range).toBe(hero.attack.range);
    expect(heroAttack(hero, staff, emptyModifiers()).splash).toBeGreaterThan(0);
    expect(weaponLines(staff).length).toBe(staff.bonuses.length + 1);
  });

  it('Kisten bieten manchmal Waffen an, Goldkisten immer; Ausrüsten ersetzt die alte für Glut', () => {
    const run = new Run('waldlaeuferin', seededRng(4));
    let weapons = 0;
    for (let i = 0; i < 100; i++) {
      run.chests.push('holz');
      if (run.openChest()!.choices.some((c) => c.weapon)) weapons++;
    }
    expect(weapons).toBeGreaterThan(20);
    expect(weapons).toBeLessThan(70);
    run.chests.push('gold');
    const gold = run.openChest()!;
    const loot = gold.choices.find((c) => c.weapon)!;
    expect(loot.weapon!.rarity).toBe('legendaer');
    run.takeLoot(loot);
    expect(run.weapon).toBe(loot.weapon);
    const glut = run.glut;
    run.takeLoot({ weapon: rollWeapon('gewoehnlich', seededRng(5)) });
    expect(run.glut).toBeGreaterThan(glut);
  });

  it('im Kampf nutzt der Held seine Waffe', () => {
    const run = new Run('waldlaeuferin', seededRng(6), { layout: { obstacles: [] }, roster: ['kobold'] });
    run.weapon = rollWeapon('legendaer', seededRng(7), 'armbrust');
    const battle = new Battle(run, heroById('waldlaeuferin'), 1, { x: 360, y: 400 });
    const events = [];
    for (let t = 0; t < 10000; t += 50) events.push(...battle.step(50));
    expect(events.some((e) => e.kind === 'shot' && e.source === 'hero')).toBe(true);
  });
});

describe('Helden freischalten', () => {
  it('am Anfang gibt es nur die Waldläuferin', () => {
    const meta = emptyMeta();
    expect(isHeroUnlocked(meta, 'waldlaeuferin')).toBe(true);
    expect(isHeroUnlocked(meta, 'ritterin')).toBe(false);
    expect(isHeroUnlocked(meta, 'barde')).toBe(false);
  });

  it('mit genug Mondsteinen kann man Helden freischalten', () => {
    const meta = emptyMeta();
    expect(unlockHero(meta, 'ritterin')).toBe(false);
    meta.mondsteine = heroById('ritterin').price + 3;
    expect(unlockHero(meta, 'ritterin')).toBe(true);
    expect(meta.mondsteine).toBe(3);
    expect(isHeroUnlocked(meta, 'ritterin')).toBe(true);
    expect(unlockHero(meta, 'ritterin')).toBe(false); // nicht zweimal bezahlen
  });

  it('wer schon mit einem Helden gespielt hat, behält ihn', () => {
    const meta = emptyMeta();
    meta.heroes.barde = { exp: 50 };
    expect(isHeroUnlocked(meta, 'barde')).toBe(true);
  });
});
