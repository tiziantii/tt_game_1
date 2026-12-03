import { allyById, drawPool, type AllyType } from './allies';
import { generateLayout, type Layout } from './map';
import type { Rng } from './rng';
import { countFamilies, type FamilyCounts } from './traits';
import { TOTAL_WAVES, waveReward } from './waves';

// Der Zustand eines Laufs (ohne Grafik): Glut, Lagerfeuer, Laden, Aufstellung.
// Jeder Lauf ist anders: eigene Karte, eigene Felder, eigene Auswahl an Verbündeten.

export const START_GLUT = 10;
export const START_FIRE = 20;
export const SHOP_SIZE = 3;
export const REROLL_COST = 2;

export interface PlacedAlly {
  allyId: string;
  level: 1 | 2;
}

export type BuyResult =
  | { ok: false; reason: 'zu-teuer' | 'kein-platz' | 'leer' }
  | { ok: true; merged: true; slot: number }
  | { ok: true; merged: false; needsSlot: true; allyId: string };

export interface RunOptions {
  layout?: Layout;
  pool?: string[];
}

export class Run {
  glut = START_GLUT;
  fire = START_FIRE;
  wave = 0; // Anzahl abgeschlossener Wellen
  shop: (string | null)[] = [];
  freeRerolls = 1;
  readonly layout: Layout;
  readonly pool: string[];
  slots: (PlacedAlly | null)[];

  constructor(
    readonly heroId: string,
    private rng: Rng = Math.random,
    options: RunOptions = {},
  ) {
    this.layout = options.layout ?? generateLayout(rng);
    this.pool = options.pool ?? drawPool(rng);
    this.slots = this.layout.slots.map(() => null);
    this.rollShop();
  }

  get finished(): boolean {
    return this.fire <= 0 || this.wave >= TOTAL_WAVES;
  }

  get won(): boolean {
    return this.fire > 0 && this.wave >= TOTAL_WAVES;
  }

  rollShop(): void {
    this.shop = Array.from({ length: SHOP_SIZE }, () => this.pool[Math.floor(this.rng() * this.pool.length)]);
  }

  rerollCost(): number {
    return this.freeRerolls > 0 ? 0 : REROLL_COST;
  }

  reroll(): boolean {
    const cost = this.rerollCost();
    if (this.glut < cost) return false;
    this.glut -= cost;
    if (this.freeRerolls > 0) this.freeRerolls -= 1;
    this.rollShop();
    return true;
  }

  placedIds(): string[] {
    return this.slots.filter((s): s is PlacedAlly => s !== null).map((s) => s.allyId);
  }

  familyCounts(): FamilyCounts {
    return countFamilies(this.placedIds());
  }

  freeSlots(): number[] {
    return this.slots.flatMap((s, i) => (s === null ? [i] : []));
  }

  /**
   * Kauft Karte Nummer `index` aus dem Laden.
   * Stehen schon zwei gleiche (Stufe 1) auf dem Feld, verschmelzen alle drei sofort zu Stufe 2.
   * Sonst muss die Szene danach noch ein freies Feld wählen lassen (place()).
   */
  buy(index: number): BuyResult {
    const allyId = this.shop[index];
    if (!allyId) return { ok: false, reason: 'leer' };
    const ally = allyById(allyId);
    if (this.glut < ally.cost) return { ok: false, reason: 'zu-teuer' };

    const twins = this.slots.flatMap((s, i) => (s && s.allyId === allyId && s.level === 1 ? [i] : []));
    if (twins.length >= 2) {
      this.glut -= ally.cost;
      this.shop[index] = null;
      this.slots[twins[0]] = { allyId, level: 2 };
      this.slots[twins[1]] = null;
      return { ok: true, merged: true, slot: twins[0] };
    }

    if (this.freeSlots().length === 0) return { ok: false, reason: 'kein-platz' };
    this.glut -= ally.cost;
    this.shop[index] = null;
    return { ok: true, merged: false, needsSlot: true, allyId };
  }

  place(allyId: string, slot: number): boolean {
    if (this.slots[slot] !== null) return false;
    this.slots[slot] = { allyId, level: 1 };
    return true;
  }

  move(from: number, to: number): boolean {
    if (!this.slots[from] || this.slots[to] !== null) return false;
    this.slots[to] = this.slots[from];
    this.slots[from] = null;
    return true;
  }

  /** Feuer verliert Lebenspunkte, wenn ein Gegner durchkommt. */
  hitFire(amount: number): void {
    this.fire = Math.max(0, this.fire - amount);
  }

  /** Nach einer überstandenen Welle: Belohnung, Heilung, neuer Laden. */
  endWave(): { reward: number; healed: number; income: number } {
    this.wave += 1;
    const reward = waveReward(this.wave);
    let healed = 0;
    let income = 0;
    for (const s of this.slots) {
      if (!s) continue;
      const ally: AllyType = allyById(s.allyId);
      const mul = s.level === 2 ? 2 : 1;
      if (ally.ability.kind === 'heal') healed += ally.ability.perWave * mul;
      if (ally.ability.kind === 'income') income += ally.ability.perWave * mul;
    }
    this.glut += reward + income;
    this.fire = Math.min(START_FIRE, this.fire + healed);
    this.freeRerolls = 1;
    this.rollShop();
    return { reward, healed, income };
  }
}
