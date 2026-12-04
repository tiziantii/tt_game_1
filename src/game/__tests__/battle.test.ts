import { describe, expect, it } from 'vitest';
import { Battle, FIRE_REACH, TURRET } from '../combat';
import { heroById } from '../heroes';
import { FIRE, SPAWN_Y, type Layout } from '../map';
import { seededRng } from '../rng';
import { Run } from '../run';
import { WAVE_SECONDS } from '../waves';

// Der Kampf: Gegner kommen von vorne als Masse, pusten am Feuer, Welle dauert WAVE_SECONDS.

const hero = heroById('ritterin');
const empty: Layout = { obstacles: [] };
const farAway = { x: 40, y: 160 }; // Held steht weit weg, damit er nicht mitkämpft

function play(battle: Battle, ms: number): ReturnType<Battle['step']> {
  const events = [];
  for (let t = 0; t < ms && !battle.done; t += 50) events.push(...battle.step(50));
  return events;
}

describe('Wellen-Kampf', () => {
  it('Gegner kommen oben aus dem Wald und laufen zum Feuer', () => {
    const run = new Run('ritterin', seededRng(1), { layout: empty, roster: ['kobold'] });
    const battle = new Battle(run, hero, 1, farAway);
    const first = play(battle, 50).find((e) => e.kind === 'spawn');
    expect(first?.kind).toBe('spawn');
    expect(battle.enemies[0].y).toBeLessThan(SPAWN_Y + 10); // ganz oben am Waldrand
    const enemy = battle.enemies[0];
    const before = Math.hypot(enemy.x - FIRE.x, enemy.y - FIRE.y);
    play(battle, 2000);
    expect(Math.hypot(enemy.x - FIRE.x, enemy.y - FIRE.y)).toBeLessThan(before - 80);
  });

  it('am Feuer pusten sie jede Sekunde', () => {
    const run = new Run('ritterin', seededRng(1), { layout: empty, roster: ['kobold'] });
    const battle = new Battle(run, hero, 1, farAway);
    const events = play(battle, 20000);
    const bites = events.filter((e) => e.kind === 'bite');
    expect(bites.length).toBeGreaterThan(0);
    expect(run.fire).toBeLessThan(run.fireMax);
    for (const e of battle.enemies.filter((x) => x.atFire)) {
      expect(Math.hypot(e.x - FIRE.x, e.y - FIRE.y)).toBeLessThanOrEqual(FIRE_REACH + e.type.size);
    }
  });

  it('nach der Wellenzeit schlafen alle übrigen Gegner ein', () => {
    const run = new Run('ritterin', seededRng(2), { layout: empty, roster: ['brummer'] });
    run.fire = 999;
    const battle = new Battle(run, hero, 8, farAway);
    const events = play(battle, WAVE_SECONDS * 1000 + 200);
    expect(battle.done).toBe(true);
    expect(events.some((e) => e.kind === 'asleep')).toBe(true);
    expect(battle.enemies).toHaveLength(0);
  });

  it('ein Boss muss besiegt werden, die Welle endet nicht von allein', () => {
    const run = new Run('ritterin', seededRng(3), { layout: empty, roster: ['kobold'] });
    run.fire = 9999;
    const battle = new Battle(run, hero, 5, farAway);
    play(battle, WAVE_SECONDS * 1000 + 5000);
    expect(battle.done).toBe(false);
    expect(battle.enemies.some((e) => e.type.boss)).toBe(true);
  });

  it('die Funkenschleuder am Feuer schießt auf Gegner in der Nähe', () => {
    const run = new Run('ritterin', seededRng(4), { layout: empty, roster: ['kobold'] });
    const battle = new Battle(run, hero, 1, farAway);
    const events = play(battle, 15000);
    const shots = events.filter((e) => e.kind === 'shot' && e.source === 'fire');
    expect(shots.length).toBeGreaterThan(0);
    for (const s of shots) if (s.kind === 'shot') expect(Math.hypot(s.to.x - FIRE.x, s.to.y - FIRE.y)).toBeLessThanOrEqual(TURRET.range + 1);
  });

  it('Gegner laufen um Steine und Verbündete herum, nicht hindurch', () => {
    const rock = { x: 360, y: 500, r: 40 };
    const run = new Run('ritterin', seededRng(5), { layout: { obstacles: [rock] }, roster: ['kobold'] });
    run.board = [{ uid: 1, allyId: 'brunnen', level: 1, copies: 1, x: 300, y: 650 }];
    run.fire = 999;
    const battle = new Battle(run, hero, 6, farAway);
    for (let t = 0; t < 25000; t += 50) {
      battle.step(50);
      for (const e of battle.enemies) {
        expect(Math.hypot(e.x - rock.x, e.y - rock.y)).toBeGreaterThan(rock.r);
        expect(Math.hypot(e.x - 300, e.y - 650)).toBeGreaterThan(20);
      }
    }
  });

  it('starke Verteidigung beendet die Welle früher', () => {
    const run = new Run('ritterin', seededRng(6), { layout: empty, roster: ['flitzer'] });
    run.level = 8;
    run.board = [
      { uid: 1, allyId: 'turm', level: 3, copies: 9, x: 360, y: 600 },
      { uid: 2, allyId: 'katapult', level: 3, copies: 9, x: 250, y: 700 },
      { uid: 3, allyId: 'katapult', level: 3, copies: 9, x: 470, y: 700 },
    ];
    const battle = new Battle(run, hero, 1, { x: 360, y: 700 });
    play(battle, WAVE_SECONDS * 1000);
    expect(battle.done).toBe(true);
    expect(battle.time).toBeLessThan(WAVE_SECONDS * 1000);
  });
});
