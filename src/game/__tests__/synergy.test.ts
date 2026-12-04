import { describe, expect, it } from 'vitest';
import { allyById } from '../allies';
import { Battle } from '../combat';
import { heroById } from '../heroes';
import { FIRE, type Layout } from '../map';
import { seededRng } from '../rng';
import { Run } from '../run';
import { allyStats } from '../stats';
import { countFamilies, roleBonus } from '../traits';
import { waveSpawns } from '../waves';

// Kombinationen: Rollen, Gegner mit Schwächen und das Zusammenspiel von Held und Verbündeten.

const empty: Layout = { obstacles: [] };
const farAway = { x: 40, y: 160 };

function play(battle: Battle, ms: number) {
  const events = [];
  for (let t = 0; t < ms && !battle.done; t += 50) events.push(...battle.step(50));
  return events;
}

describe('Rollen und Kombinationen', () => {
  it('jeder Verbündete zählt für Familie und Rolle', () => {
    const counts = countFamilies(['wolf', 'igel', 'bogen']);
    expect(counts.tiere).toBe(2);
    expect(counts.kaempfer).toBe(2);
    expect(counts.schuetzen).toBe(1);
    expect(roleBonus('kaempfer', counts)).toBeGreaterThan(0);
  });

  it('der Held zählt für seine Lieblingsrolle mit', () => {
    const run = new Run('waldlaeuferin', seededRng(1), { layout: empty });
    expect(heroById('waldlaeuferin').leads).toBe('schuetzen');
    expect(run.familyCounts().schuetzen).toBe(1);
    run.board = [{ uid: 1, allyId: 'eule', level: 1, copies: 1, x: 360, y: 700 }];
    expect(roleBonus('schuetzen', run.familyCounts())).toBeGreaterThan(0);
  });

  it('Kämpfer erreichen keine fliegenden Gegner', () => {
    const run = new Run('ritterin', seededRng(2), { layout: empty, roster: ['nebel'] });
    run.board = [{ uid: 1, allyId: 'wolf', level: 3, copies: 9, x: FIRE.x, y: FIRE.y - 80 }];
    run.fire = 9999;
    const events = play(new Battle(run, heroById('ritterin'), 1, farAway), 15000);
    expect(events.some((e) => e.kind === 'shot' && e.uid === 1)).toBe(false);
  });

  it('Schützen treffen Flieger', () => {
    const run = new Run('ritterin', seededRng(2), { layout: empty, roster: ['nebel'] });
    run.board = [{ uid: 1, allyId: 'bogen', level: 1, copies: 1, x: FIRE.x, y: FIRE.y - 80 }];
    run.fire = 9999;
    const events = play(new Battle(run, heroById('ritterin'), 1, farAway), 15000);
    expect(events.some((e) => e.kind === 'shot' && e.uid === 1)).toBe(true);
  });

  it('Kämpfer durchbrechen Panzer, andere nicht', () => {
    const run = new Run('barde', seededRng(3), { layout: empty, roster: ['kaefer'] });
    const battle = new Battle(run, heroById('barde'), 1, farAway);
    play(battle, 100);
    const e = battle.enemies[0];
    const hit = (battle as unknown as { hit(e: unknown, d: number, ev: unknown[], pierce: boolean): void }).hit.bind(battle);
    const hp = e.hp;
    hit(e, 7, [], true); // Kämpfer: voller Schaden
    expect(hp - e.hp).toBe(7);
    hit(e, 7, [], false); // alle anderen: Panzer zieht ab
    expect(hp - e.hp).toBe(7 + 7 - e.type.armor);
    expect(allyById('fackel').role).toBe('kaempfer');
  });

  it('der Fuchs markiert: markierte Gegner bekommen mehr Schaden', () => {
    const run = new Run('ritterin', seededRng(4), { layout: empty, roster: ['brummer'] });
    run.board = [{ uid: 1, allyId: 'fuchs', level: 1, copies: 1, x: FIRE.x, y: FIRE.y - 100 }];
    run.fire = 9999;
    const battle = new Battle(run, heroById('ritterin'), 1, farAway);
    let marked = false;
    for (let t = 0; t < 40000 && !marked && !battle.done; t += 50) {
      battle.step(50);
      marked = battle.enemies.some((e) => e.markedUntil > battle.time && e.markBonus > 0);
    }
    expect(marked).toBe(true);
  });

  it('der Glockenturm lässt Gegner kurz stehen bleiben', () => {
    const run = new Run('ritterin', seededRng(5), { layout: empty, roster: ['kobold'] });
    run.board = [{ uid: 1, allyId: 'glocke', level: 1, copies: 1, x: FIRE.x, y: FIRE.y - 60 }];
    run.fire = 9999;
    const battle = new Battle(run, heroById('ritterin'), 1, farAway);
    const events = play(battle, 15000);
    expect(events.some((e) => e.kind === 'pulse' && e.stun)).toBe(true);
  });

  it('der Trommler macht Verbündete in der Nähe schneller', () => {
    const wolf = allyById('wolf');
    const counts = countFamilies(['wolf']);
    const hero = heroById('ritterin');
    const normal = allyStats(wolf, 1, counts, hero, false);
    const drum = allyStats(wolf, 1, counts, hero, false, undefined, { speed: 0.25 });
    expect(drum.cooldownMs).toBeLessThan(normal.cooldownMs);
  });

  it('die Spezialfähigkeit feuert die Lieblingsrolle in der Aura an', () => {
    const run = new Run('ritterin', seededRng(6), { layout: empty, roster: ['kobold'] });
    run.board = [
      { uid: 1, allyId: 'wolf', level: 1, copies: 1, x: 360, y: 700 },
      { uid: 2, allyId: 'bogen', level: 1, copies: 1, x: 370, y: 720 },
    ];
    const battle = new Battle(run, heroById('ritterin'), 1, { x: 360, y: 710 });
    const events = battle.useSpecial();
    const rally = events.find((e) => e.kind === 'rally');
    expect(rally && rally.kind === 'rally' ? rally.uids : []).toEqual([1]); // nur der Kämpfer
    expect(battle.rallyUntil).toBeGreaterThan(battle.time);
  });

  it('ab Welle 3 kommen manchmal zwei Gruppen gleichzeitig von links und rechts', () => {
    let found = false;
    for (let seed = 1; seed < 20 && !found; seed++) {
      const spawns = waveSpawns(8, ['kobold', 'flitzer', 'kaefer'], seededRng(seed));
      const byTime = new Map<number, number[]>();
      for (const s of spawns) byTime.set(s.delayMs, [...(byTime.get(s.delayMs) ?? []), s.x]);
      found = [...byTime.values()].some((xs) => Math.min(...xs) < 300 && Math.max(...xs) > 420);
    }
    expect(found).toBe(true);
  });
});
