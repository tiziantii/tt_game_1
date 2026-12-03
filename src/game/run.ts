import { allyById, drawPool, type AllyType } from './allies';
import { drawRoster, type EnemyId } from './enemies';
import {
  BACKPACK_SIZE,
  SELL_ITEM_GLUT,
  chestChoices,
  modifiersFor,
  type ChestKind,
  type Modifiers,
  type OwnedItem,
} from './items';
import { generateLayout, type Layout } from './map';
import type { Rng } from './rng';
import { countFamilies, type FamilyCounts } from './traits';
import { TOTAL_WAVES, waveReward } from './waves';

// Der Zustand eines Laufs (ohne Grafik): Glut, Lagerfeuer, Laden, Aufstellung, Rucksack.
// Jeder Lauf ist anders: eigene Karte, eigene Gegner, eigene Auswahl an Verbündeten.

export const START_GLUT = 10;
export const START_FIRE = 20;
export const SHOP_SIZE = 3;
export const REROLL_COST = 2;

export interface PlacedAlly {
  allyId: string;
  level: 1 | 2;
}

export type BuyResult =
  | { ok: false; reason: 'zu-teuer' | 'feld-belegt' | 'leer' }
  | { ok: true; merged: boolean; slot: number };

export interface RunOptions {
  layout?: Layout;
  pool?: string[];
  roster?: EnemyId[];
}

export class Run {
  glut = START_GLUT;
  fire = START_FIRE;
  wave = 0; // Anzahl abgeschlossener Wellen
  shop: (string | null)[] = [];
  freeRerolls = 1;
  items: OwnedItem[] = [];
  /** Kisten, die in der letzten Welle gefallen sind und noch geöffnet werden. */
  chests: ChestKind[] = [];
  revivesUsed = 0;
  readonly layout: Layout;
  readonly pool: string[];
  readonly roster: EnemyId[];
  slots: (PlacedAlly | null)[];

  constructor(
    readonly heroId: string,
    readonly rng: Rng = Math.random,
    options: RunOptions = {},
  ) {
    this.layout = options.layout ?? generateLayout(rng);
    this.pool = options.pool ?? drawPool(rng);
    this.roster = options.roster ?? drawRoster(rng);
    this.slots = this.layout.slots.map(() => null);
    this.rollShop();
  }

  get mods(): Modifiers {
    return modifiersFor(this.items);
  }

  get fireMax(): number {
    return START_FIRE + this.mods.fireMax;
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
    const counts = countFamilies(this.placedIds());
    const extra = this.mods.extraFamily;
    return { menschen: counts.menschen + extra, tiere: counts.tiere + extra, gebaeude: counts.gebaeude + extra };
  }

  freeSlots(): number[] {
    return this.slots.flatMap((s, i) => (s === null ? [i] : []));
  }

  /** Gleiche Verbündete (Stufe 1) auf dem Feld, mit denen ein Kauf verschmelzen würde. */
  private twinsOf(allyId: string): number[] {
    return this.slots.flatMap((s, i) => (s && s.allyId === allyId && s.level === 1 ? [i] : []));
  }

  /** Würde der Kauf dieser Karte sofort zu Stufe 2 verschmelzen? */
  wouldMerge(index: number): boolean {
    const allyId = this.shop[index];
    return !!allyId && this.twinsOf(allyId).length >= this.mods.mergeNeeds - 1;
  }

  canAfford(index: number): boolean {
    const allyId = this.shop[index];
    return !!allyId && this.glut >= allyById(allyId).cost;
  }

  /**
   * Kauft Karte `index` und stellt sie auf Feld `slot` – in einem Schritt.
   * Erst wenn ein Feld gewählt ist, wird bezahlt. So kann man jederzeit abbrechen.
   * Würde der Kauf verschmelzen, ist das Feld egal (slot darf dann null sein).
   */
  buy(index: number, slot: number | null): BuyResult {
    const allyId = this.shop[index];
    if (!allyId) return { ok: false, reason: 'leer' };
    const ally = allyById(allyId);
    if (this.glut < ally.cost) return { ok: false, reason: 'zu-teuer' };

    const twins = this.twinsOf(allyId);
    if (twins.length >= this.mods.mergeNeeds - 1) {
      const keep = slot !== null && twins.includes(slot) ? slot : twins[0];
      this.glut -= ally.cost;
      this.shop[index] = null;
      for (const t of twins.slice(0, this.mods.mergeNeeds - 1)) this.slots[t] = null;
      this.slots[keep] = { allyId, level: 2 };
      return { ok: true, merged: true, slot: keep };
    }

    if (slot === null || this.slots[slot] !== null) return { ok: false, reason: 'feld-belegt' };
    this.glut -= ally.cost;
    this.shop[index] = null;
    this.slots[slot] = { allyId, level: 1 };
    return { ok: true, merged: false, slot };
  }

  /** Umstellen. Ist das Ziel belegt, tauschen beide die Plätze. */
  move(from: number, to: number): boolean {
    if (!this.slots[from] || from === to) return false;
    [this.slots[from], this.slots[to]] = [this.slots[to], this.slots[from]];
    return true;
  }

  sellValue(slot: number): number {
    const placed = this.slots[slot];
    if (!placed) return 0;
    const cost = allyById(placed.allyId).cost;
    return placed.level === 2 ? cost * 2 : Math.max(1, cost - 1);
  }

  sell(slot: number): number {
    const value = this.sellValue(slot);
    if (value > 0) {
      this.glut += value;
      this.slots[slot] = null;
    }
    return value;
  }

  /** Feuer verliert Lebenspunkte, wenn ein Gegner durchkommt. Die Ewige Flamme rettet einmal. */
  hitFire(amount: number): boolean {
    this.fire = Math.max(0, this.fire - amount);
    if (this.fire === 0 && this.revivesUsed < this.mods.revives) {
      this.revivesUsed += 1;
      this.fire = 5;
      return true;
    }
    return false;
  }

  /** Nächste Kiste öffnen: 3 Gegenstände zur Auswahl. */
  openChest(): { kind: ChestKind; choices: OwnedItem[] } | null {
    const kind = this.chests.shift();
    if (!kind) return null;
    return { kind, choices: chestChoices(kind, this.wave, this.rng) };
  }

  backpackFull(): boolean {
    return this.items.length >= BACKPACK_SIZE;
  }

  /** Gegenstand nehmen. Ist der Rucksack voll, muss `replace` sagen, welcher raus soll (wird verkauft). */
  takeItem(item: OwnedItem, replace?: number): boolean {
    const maxBefore = this.fireMax;
    if (!this.backpackFull()) {
      this.items.push(item);
    } else {
      if (replace === undefined || !this.items[replace]) return false;
      this.glut += SELL_ITEM_GLUT[this.items[replace].rarity];
      this.items[replace] = item;
    }
    // Mehr Holz = mehr Feuer sofort; weniger Holz = Feuer höchstens so groß wie erlaubt.
    this.fire = Math.max(1, Math.min(this.fireMax, this.fire + Math.max(0, this.fireMax - maxBefore)));
    return true;
  }

  /** Nach einer überstandenen Welle: Belohnung, Heilung, neuer Laden. */
  endWave(): { reward: number; healed: number; income: number } {
    this.wave += 1;
    const reward = waveReward(this.wave);
    const mods = this.mods;
    let healed = 0;
    let income = mods.incomePerWave;
    for (const s of this.slots) {
      if (!s) continue;
      const ally: AllyType = allyById(s.allyId);
      const mul = s.level === 2 ? 2 : 1;
      if (ally.ability.kind === 'heal') healed += ally.ability.perWave * mul;
      if (ally.ability.kind === 'income') income += ally.ability.perWave * mul;
    }
    this.glut += reward + income;
    this.fire = Math.min(this.fireMax, this.fire + healed);
    this.freeRerolls = 1;
    this.rollShop();
    return { reward, healed, income };
  }
}
