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
import { canPlace, generateLayout, type Layout, type Point } from './map';
import type { Rng } from './rng';
import type { UnitLevel } from './stats';
import { countFamilies, type FamilyCounts } from './traits';
import { TOTAL_WAVES, waveReward } from './waves';

// Der Zustand eines Laufs (ohne Grafik): Glut, Feuer, Level, Laden, Bank, Aufstellung, Rucksack.
//
// So funktioniert das Team:
//  - Gekaufte Verbündete landen auf der Bank (6 Plätze).
//  - Von der Bank zieht man sie frei auf die Wiese. Wie viele auf der Wiese stehen dürfen,
//    hängt vom Level ab (Level 1 = 1 Verbündeter, Level 2 = 2, …).
//  - Level steigt durch EXP: jede Welle gibt EXP, und man kann EXP mit Glut kaufen.
//  - Hat man 3 gleiche (egal ob Bank oder Wiese), verschmelzen sie zu einer höheren Stufe.

export const START_GLUT = 8;
export const START_FIRE = 20;
export const SHOP_SIZE = 3;
export const REROLL_COST = 2;
export const BENCH_SIZE = 6;
export const MAX_LEVEL = 8;
export const EXP_PER_WAVE = 2;
export const EXP_BUY_COST = 4; // Glut
export const EXP_BUY_AMOUNT = 4;
/** EXP, die man braucht, um von Level n auf n+1 zu kommen (Index 0 = von 1 auf 2). */
export const EXP_TO_NEXT = [2, 4, 8, 12, 18, 26, 34] as const;

export interface Unit {
  uid: number;
  allyId: string;
  level: UnitLevel;
}

export interface BoardUnit extends Unit, Point {}

export type BuyResult =
  | { ok: false; reason: 'zu-teuer' | 'bank-voll' | 'leer' }
  | { ok: true; uid: number; merged: UnitLevel | null };

export interface RunOptions {
  layout?: Layout;
  pool?: string[];
  roster?: EnemyId[];
}

export class Run {
  glut = START_GLUT;
  fire = START_FIRE;
  wave = 0; // Anzahl abgeschlossener Wellen
  level = 1;
  exp = 0; // EXP im aktuellen Level
  shop: (string | null)[] = [];
  /** Gesperrte Karten bleiben beim Neu-Würfeln und nach der Welle im Laden liegen. */
  locked: boolean[] = Array.from({ length: SHOP_SIZE }, () => false);
  /** Nur das allererste Neu-Würfeln des Laufs ist gratis. */
  freeRerollUsed = false;
  items: OwnedItem[] = [];
  chests: ChestKind[] = [];
  revivesUsed = 0;
  board: BoardUnit[] = [];
  bench: (Unit | null)[] = Array.from({ length: BENCH_SIZE }, () => null);
  readonly layout: Layout;
  readonly pool: string[];
  readonly roster: EnemyId[];
  private nextUid = 1;

  constructor(
    readonly heroId: string,
    readonly rng: Rng = Math.random,
    options: RunOptions = {},
  ) {
    this.layout = options.layout ?? generateLayout(rng);
    this.pool = options.pool ?? drawPool(rng);
    this.roster = options.roster ?? drawRoster(rng);
    this.rollShop();
  }

  // ---------- allgemein ----------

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

  /** Wie viele Verbündete gleichzeitig auf der Wiese stehen dürfen. */
  get teamSize(): number {
    return this.level;
  }

  get expNeeded(): number {
    return this.level >= MAX_LEVEL ? 0 : EXP_TO_NEXT[this.level - 1];
  }

  familyCounts(): FamilyCounts {
    const counts = countFamilies(this.board.map((u) => u.allyId));
    const extra = this.mods.extraFamily;
    return { menschen: counts.menschen + extra, tiere: counts.tiere + extra, gebaeude: counts.gebaeude + extra };
  }

  // ---------- Level ----------

  gainExp(amount: number): number {
    let levels = 0;
    this.exp += amount;
    while (this.level < MAX_LEVEL && this.exp >= this.expNeeded) {
      this.exp -= this.expNeeded;
      this.level += 1;
      levels += 1;
    }
    if (this.level >= MAX_LEVEL) this.exp = 0;
    return levels;
  }

  canBuyExp(): boolean {
    return this.level < MAX_LEVEL && this.glut >= EXP_BUY_COST;
  }

  buyExp(): number {
    if (!this.canBuyExp()) return -1;
    this.glut -= EXP_BUY_COST;
    return this.gainExp(EXP_BUY_AMOUNT);
  }

  // ---------- Laden ----------

  rollShop(): void {
    this.shop = Array.from({ length: SHOP_SIZE }, (_, i) =>
      this.locked[i] && this.shop[i] ? this.shop[i] : this.pool[Math.floor(this.rng() * this.pool.length)],
    );
  }

  /** Karte sperren oder entsperren. Gibt den neuen Zustand zurück. */
  toggleLock(index: number): boolean {
    if (!this.shop[index]) return false;
    this.locked[index] = !this.locked[index];
    return this.locked[index];
  }

  rerollCost(): number {
    return this.freeRerollUsed ? REROLL_COST : 0;
  }

  reroll(): boolean {
    const cost = this.rerollCost();
    if (this.glut < cost) return false;
    this.glut -= cost;
    this.freeRerollUsed = true;
    this.rollShop();
    return true;
  }

  canAfford(index: number): boolean {
    const allyId = this.shop[index];
    return !!allyId && this.glut >= allyById(allyId).cost;
  }

  /** Alle Einheiten (Wiese und Bank). */
  allUnits(): Unit[] {
    return [...this.board, ...this.bench.filter((u): u is Unit => u !== null)];
  }

  /** Würde der Kauf dieser Karte sofort verschmelzen? */
  wouldMerge(index: number): boolean {
    const allyId = this.shop[index];
    if (!allyId) return false;
    return this.allUnits().filter((u) => u.allyId === allyId && u.level === 1).length >= this.mods.mergeNeeds - 1;
  }

  /** Kauft Karte `index`. Die Einheit kommt auf die Bank, oder verschmilzt direkt. */
  buy(index: number): BuyResult {
    const allyId = this.shop[index];
    if (!allyId) return { ok: false, reason: 'leer' };
    const ally = allyById(allyId);
    if (this.glut < ally.cost) return { ok: false, reason: 'zu-teuer' };
    const merge = this.wouldMerge(index);
    const benchSlot = this.bench.indexOf(null);
    if (!merge && benchSlot < 0) return { ok: false, reason: 'bank-voll' };

    this.glut -= ally.cost;
    this.shop[index] = null;
    this.locked[index] = false;
    const unit: Unit = { uid: this.nextUid++, allyId, level: 1 };
    if (merge) {
      const result = this.mergeWith(unit);
      return { ok: true, uid: result.uid, merged: result.level };
    }
    this.bench[benchSlot] = unit;
    return { ok: true, uid: unit.uid, merged: null };
  }

  /**
   * Verschmilzt eine neue Einheit mit gleichen vorhandenen. Die neue Stufe bleibt dort stehen,
   * wo die erste passende Einheit war (Wiese bevorzugt). Kann mehrfach hintereinander passieren.
   */
  private mergeWith(unit: Unit): Unit {
    let current = unit;
    let placedOnBoard = false;
    for (;;) {
      const needs = this.mods.mergeNeeds;
      const same = this.allUnits().filter((u) => u.allyId === current.allyId && u.level === current.level && u.uid !== current.uid);
      if (same.length < needs - 1 || current.level >= 3) break;
      const used = same
        .sort((a, b) => Number(this.isOnBoard(b.uid)) - Number(this.isOnBoard(a.uid)))
        .slice(0, needs - 1);
      const keep = used[0];
      for (const u of used.slice(1)) this.removeUnit(u.uid);
      if (placedOnBoard) this.removeUnit(current.uid);
      keep.level = (current.level + 1) as UnitLevel;
      current = keep;
      placedOnBoard = true; // `current` steht jetzt schon irgendwo
    }
    return current;
  }

  isOnBoard(uid: number): boolean {
    return this.board.some((u) => u.uid === uid);
  }

  findUnit(uid: number): Unit | undefined {
    return this.allUnits().find((u) => u.uid === uid);
  }

  private removeUnit(uid: number): void {
    this.board = this.board.filter((u) => u.uid !== uid);
    this.bench = this.bench.map((u) => (u && u.uid === uid ? null : u));
  }

  // ---------- Aufstellen ----------

  /** Ist das ein erlaubter Platz für diese Einheit? */
  canPlaceAt(uid: number, p: Point): boolean {
    const others = this.board.filter((u) => u.uid !== uid);
    return canPlace(this.layout, p, others);
  }

  /** Einheit von der Bank auf die Wiese stellen, oder auf der Wiese verschieben. */
  place(uid: number, where: Point): 'ok' | 'team-voll' | 'kein-platz' {
    const p = { x: Math.round(where.x), y: Math.round(where.y) };
    if (!this.canPlaceAt(uid, p)) return 'kein-platz';
    const onBoard = this.board.find((u) => u.uid === uid);
    if (onBoard) {
      onBoard.x = p.x;
      onBoard.y = p.y;
      return 'ok';
    }
    const benchIndex = this.bench.findIndex((u) => u?.uid === uid);
    if (benchIndex < 0) return 'kein-platz';
    if (this.board.length >= this.teamSize) return 'team-voll';
    const unit = this.bench[benchIndex]!;
    this.bench[benchIndex] = null;
    this.board.push({ ...unit, x: p.x, y: p.y });
    return 'ok';
  }

  /** Einheit auf einen Bankplatz legen (von der Wiese oder einem anderen Bankplatz). Tauscht, wenn besetzt. */
  toBench(uid: number, benchIndex: number): boolean {
    if (benchIndex < 0 || benchIndex >= BENCH_SIZE) return false;
    const target = this.bench[benchIndex];
    const fromBench = this.bench.findIndex((u) => u?.uid === uid);
    if (fromBench >= 0) {
      [this.bench[fromBench], this.bench[benchIndex]] = [target, this.bench[fromBench]];
      return true;
    }
    const onBoard = this.board.find((u) => u.uid === uid);
    if (!onBoard) return false;
    const unit: Unit = { uid: onBoard.uid, allyId: onBoard.allyId, level: onBoard.level };
    if (target) {
      // Tauschen: die Bank-Einheit geht an den Platz auf der Wiese
      this.board = this.board.map((u) => (u.uid === uid ? { ...target, x: onBoard.x, y: onBoard.y } : u));
    } else {
      this.board = this.board.filter((u) => u.uid !== uid);
    }
    this.bench[benchIndex] = unit;
    return true;
  }

  sellValue(uid: number): number {
    const unit = this.findUnit(uid);
    if (!unit) return 0;
    const cost = allyById(unit.allyId).cost;
    return unit.level === 1 ? Math.max(1, cost - 1) : cost * (unit.level === 2 ? 2 : 6);
  }

  sell(uid: number): number {
    const value = this.sellValue(uid);
    if (value > 0) {
      this.glut += value;
      this.removeUnit(uid);
    }
    return value;
  }

  // ---------- Feuer, Kisten, Wellen ----------

  hitFire(amount: number): boolean {
    this.fire = Math.max(0, this.fire - amount);
    if (this.fire === 0 && this.revivesUsed < this.mods.revives) {
      this.revivesUsed += 1;
      this.fire = 5;
      return true;
    }
    return false;
  }

  openChest(): { kind: ChestKind; choices: OwnedItem[] } | null {
    const kind = this.chests.shift();
    if (!kind) return null;
    return { kind, choices: chestChoices(kind, this.wave, this.rng) };
  }

  backpackFull(): boolean {
    return this.items.length >= BACKPACK_SIZE;
  }

  takeItem(item: OwnedItem, replace?: number): boolean {
    const maxBefore = this.fireMax;
    if (!this.backpackFull()) {
      this.items.push(item);
    } else {
      if (replace === undefined || !this.items[replace]) return false;
      this.glut += SELL_ITEM_GLUT[this.items[replace].rarity];
      this.items[replace] = item;
    }
    this.fire = Math.max(1, Math.min(this.fireMax, this.fire + Math.max(0, this.fireMax - maxBefore)));
    return true;
  }

  /** Nach einer überstandenen Welle: Belohnung, EXP, Heilung, neuer Laden. */
  endWave(): { reward: number; healed: number; income: number; levelUps: number } {
    this.wave += 1;
    const reward = waveReward(this.wave);
    const mods = this.mods;
    let healed = 0;
    let income = mods.incomePerWave;
    for (const u of this.board) {
      const ally: AllyType = allyById(u.allyId);
      const mul = u.level;
      if (ally.ability.kind === 'heal') healed += ally.ability.perWave * mul;
      if (ally.ability.kind === 'income') income += ally.ability.perWave * mul;
    }
    this.glut += reward + income;
    this.fire = Math.min(this.fireMax, this.fire + healed);
    const levelUps = this.gainExp(EXP_PER_WAVE);
    this.rollShop();
    return { reward, healed, income, levelUps };
  }
}
