import { TIER_COPIES, allyById, drawPool, tierOdds, type AllyType, type Tier } from './allies';
import { drawRoster, type EnemyId } from './enemies';
import {
  BACKPACK_SIZE,
  SELL_ITEM_GLUT,
  chestChoices,
  emptyModifiers,
  rollRarity,
  modifiersFor,
  type ChestKind,
  type Modifiers,
  type OwnedItem,
} from './items';
import { FIRE, PLACE_MIN_GAP, canPlace, generateLayout, type Layout, type Point } from './map';
import type { Rng } from './rng';
import type { UnitLevel } from './stats';
import { heroById } from './heroes';
import { countFamilies, roleBonus, type TraitCounts } from './traits';
import { TOTAL_WAVES, interest, waveReward } from './waves';
import { SELL_WEAPON_GLUT, WEAPON_CHEST_CHANCE, rollWeapon, weaponBonus, type OwnedWeapon } from './weapons';

/** Eine Belohnung aus einer Kiste: ein Gegenstand für den Rucksack oder eine Waffe für den Helden. */
export type Loot = { item: OwnedItem; weapon?: undefined } | { weapon: OwnedWeapon; item?: undefined };

// Der Zustand eines Laufs (ohne Grafik): Glut, Feuer, Level, Laden, Bank, Aufstellung, Rucksack.
//
// So funktioniert das Team:
//  - Gekaufte Verbündete landen auf der Bank (6 Plätze).
//  - Von der Bank zieht man sie frei auf die Wiese. Wie viele auf der Wiese stehen dürfen,
//    hängt vom Level ab (Level 1 = 1 Verbündeter, Level 2 = 2, …).
//  - Level steigt von selbst: jede überstandene Welle gibt EXP (kaufen kann man EXP nicht,
//    damit es für Einsteiger eine Sache weniger zu verstehen gibt).
//  - Hat man 3 gleiche (egal ob Bank oder Wiese), verschmelzen sie zu einer höheren Stufe.
//  - Der Laden zieht aus einem gemeinsamen Beutel mit begrenzten Kopien (siehe allies.ts).
//    Welche Seltenheit kommt, hängt vom Level ab.

export const START_GLUT = 3;
export const START_FIRE = 30;
export const SHOP_SIZE = 3;
export const REROLL_COST = 1;
export const BENCH_SIZE = 6;
export const MAX_LEVEL = 8;
export const EXP_PER_WAVE = 2;
/** In den ersten Wellen kann das Feuer nicht ausgehen (bleibt bei 1), damit niemand sofort verliert. */
export const PROTECTED_WAVES = 2;
/** So viel Glut gibt es, wenn man eine Kiste überspringt. */
export const SKIP_CHEST_GLUT = 1;
/**
 * EXP, die man braucht, um von Level n auf n+1 zu kommen (Index 0 = von 1 auf 2).
 * Mit 2 EXP pro Welle: Level 2 nach Welle 1, 3 nach 2, 4 nach 4, 5 nach 6, 6 nach 8, 7 nach 11, 8 nach 14.
 */
export const EXP_TO_NEXT = [2, 2, 4, 4, 4, 6, 6] as const;

export interface Unit {
  uid: number;
  allyId: string;
  level: UnitLevel;
  /** Wie viele Kopien aus dem Beutel in dieser Einheit stecken (★ = 1, ★★ = 3, ★★★ = 9). */
  copies: number;
}

export interface BoardUnit extends Unit, Point {}

export type BuyResult =
  | { ok: false; reason: 'zu-teuer' | 'bank-voll' | 'leer' }
  | { ok: true; uid: number; merged: UnitLevel | null };

export interface RunOptions {
  layout?: Layout;
  pool?: string[];
  roster?: EnemyId[];
  /** Rundenübergreifende Boni (Heldenstufe, Talente, Werkstatt), siehe meta.ts. */
  base?: Modifiers;
  /** Wie viele Wellen diese Nacht hat (kurze Nacht 10, lange Nacht 20). */
  totalWaves?: number;
  /** Wie zäh die Gegner sind (1 = normal). Die kurze Nacht ist etwas zäher, damit sie spannend bleibt. */
  enemyHp?: number;
  /** Zinsen auf gesparte Glut? Für Einsteiger erst ab der dritten Runde (siehe meta.ts). */
  interest?: boolean;
  /** Welche Verbündeten freigeschaltet sind (sonst alle). */
  available?: readonly string[];
  /** Waffe aus der Waffenkammer, mit der der Held startet. */
  weapon?: OwnedWeapon | null;
}

export class Run {
  glut: number;
  fire: number;
  wave = 0; // Anzahl abgeschlossener Wellen
  level = 1;
  exp = 0; // EXP im aktuellen Level
  shop: (string | null)[] = [];
  /** Gesperrte Karten bleiben beim Neu-Würfeln und nach der Welle im Laden liegen. */
  locked: boolean[] = Array.from({ length: SHOP_SIZE }, () => false);
  /** Nur das allererste Neu-Würfeln des Laufs ist gratis. */
  freeRerollUsed = false;
  items: OwnedItem[] = [];
  /** Die Waffe des Helden (null = Grundangriff des Helden). */
  weapon: OwnedWeapon | null = null;
  chests: ChestKind[] = [];
  revivesUsed = 0;
  board: BoardUnit[] = [];
  bench: (Unit | null)[] = Array.from({ length: BENCH_SIZE }, () => null);
  readonly layout: Layout;
  readonly pool: string[];
  readonly roster: EnemyId[];
  readonly base: Modifiers;
  readonly totalWaves: number;
  readonly enemyHp: number;
  readonly interestOn: boolean;
  private nextUid = 1;

  constructor(
    readonly heroId: string,
    readonly rng: Rng = Math.random,
    options: RunOptions = {},
  ) {
    this.layout = options.layout ?? generateLayout(rng);
    this.pool = options.pool ?? drawPool(rng, options.available);
    this.totalWaves = options.totalWaves ?? TOTAL_WAVES;
    this.enemyHp = options.enemyHp ?? 1;
    this.interestOn = options.interest ?? true;
    this.weapon = options.weapon ?? null;
    this.roster = options.roster ?? drawRoster(rng);
    this.base = options.base ?? emptyModifiers();
    this.glut = START_GLUT + this.base.startGlut;
    this.fire = this.fireMax;
    this.rollShop();
  }

  // ---------- allgemein ----------

  get mods(): Modifiers {
    const m = modifiersFor(this.items, this.base);
    // Extra-Boni der Waffe, die nicht nur den Angriff betreffen
    m.auraRadius += weaponBonus(this.weapon, 'aura');
    m.specialCooldown += weaponBonus(this.weapon, 'special');
    return m;
  }

  get fireMax(): number {
    return START_FIRE + this.mods.fireMax;
  }

  get finished(): boolean {
    return this.fire <= 0 || this.wave >= this.totalWaves;
  }

  get won(): boolean {
    return this.fire > 0 && this.wave >= this.totalWaves;
  }

  /** Wie viele Verbündete gleichzeitig auf der Wiese stehen dürfen. */
  get teamSize(): number {
    return this.level;
  }

  get expNeeded(): number {
    return this.level >= MAX_LEVEL ? 0 : EXP_TO_NEXT[this.level - 1];
  }

  /** Familien und Rollen auf der Wiese. Der Held zählt für seine Lieblingsrolle mit. */
  familyCounts(): TraitCounts {
    const counts = countFamilies(this.board.map((u) => u.allyId));
    const extra = this.mods.extraFamily;
    counts.menschen += extra;
    counts.tiere += extra;
    counts.gebaeude += extra;
    counts[heroById(this.heroId).leads] += 1;
    return counts;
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

  // ---------- Laden ----------

  /** Wie viele Kopien dieses Verbündeten noch im Beutel sind. */
  remainingCopies(allyId: string): number {
    if (!this.pool.includes(allyId)) return 0;
    const owned = this.allUnits().filter((u) => u.allyId === allyId).reduce((sum, u) => sum + u.copies, 0);
    const inShop = this.shop.filter((id) => id === allyId).length;
    return Math.max(0, TIER_COPIES[allyById(allyId).tier] - owned - inShop);
  }

  /** Eine Karte aus dem Beutel ziehen: erst die Seltenheit (nach Level), dann die Einheit. */
  private drawCard(): string | null {
    const byTier = new Map<Tier, { id: string; left: number }[]>();
    for (const id of this.pool) {
      const left = this.remainingCopies(id);
      if (left <= 0) continue;
      const tier = allyById(id).tier;
      byTier.set(tier, [...(byTier.get(tier) ?? []), { id, left }]);
    }
    const odds = tierOdds(this.level);
    const tiers = ([1, 2, 3] as Tier[]).filter((t) => byTier.has(t) && odds[t - 1] > 0);
    // Ist eine Seltenheit leer, rutscht ihre Chance auf die anderen.
    const choices = tiers.length > 0 ? tiers : ([1, 2, 3] as Tier[]).filter((t) => byTier.has(t));
    if (choices.length === 0) return null;
    const weights = choices.map((t) => (tiers.length > 0 ? odds[t - 1] : 1));
    let r = this.rng() * weights.reduce((a, b) => a + b, 0);
    let tier = choices[choices.length - 1];
    for (let i = 0; i < choices.length; i++) {
      r -= weights[i];
      if (r < 0) {
        tier = choices[i];
        break;
      }
    }
    const units = byTier.get(tier)!;
    let pick = this.rng() * units.reduce((a, u) => a + u.left, 0);
    for (const u of units) {
      pick -= u.left;
      if (pick < 0) return u.id;
    }
    return units[units.length - 1].id;
  }

  rollShop(): void {
    // Nicht gesperrte Karten gehen zurück in den Beutel, dann wird neu gezogen.
    this.shop = Array.from({ length: SHOP_SIZE }, (_, i) => (this.locked[i] ? (this.shop[i] ?? null) : null));
    for (let i = 0; i < SHOP_SIZE; i++) {
      if (this.shop[i] === null) {
        this.locked[i] = false;
        this.shop[i] = this.drawCard();
      }
    }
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
    const unit: Unit = { uid: this.nextUid++, allyId, level: 1, copies: 1 };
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
      keep.copies = used.reduce((sum, u) => sum + u.copies, current.copies);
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

  /**
   * Freier Platz vor dem Feuer für eine Einheit: Wir suchen in Bögen um das Feuer herum,
   * zuerst nah und mittig, dann weiter außen. So stehen automatisch gestellte Verbündete
   * gut geschützt zwischen Wald und Feuer. `avoid` sind weitere besetzte Stellen (z. B. der Held).
   * `null`, wenn nirgends Platz ist.
   */
  freeSpotNearFire(uid: number, avoid: readonly Point[] = []): Point | null {
    for (let r = 150; r <= 600; r += 50) {
      // Winkel von „gerade nach oben“ abwechselnd nach links und rechts
      for (let step = 0; step <= 8; step++) {
        for (const side of step === 0 ? [0] : [-1, 1]) {
          const a = -Math.PI / 2 + side * step * (Math.PI / 16);
          const p = { x: Math.round(FIRE.x + Math.cos(a) * r), y: Math.round(FIRE.y + Math.sin(a) * r) };
          const free = avoid.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= PLACE_MIN_GAP);
          if (free && this.canPlaceAt(uid, p)) return p;
        }
      }
    }
    return null;
  }

  /**
   * Wie bei Auto-Battlern: Sind beim Start der Welle noch Plätze im Team frei,
   * stellen sich wartende Verbündete von der Bank selbst auf die Wiese (stärkste zuerst).
   * Gibt die Einheiten zurück, die nachgerückt sind.
   */
  autoFillTeam(avoid: readonly Point[] = []): Unit[] {
    const moved: Unit[] = [];
    const waiting = this.bench
      .filter((u): u is Unit => u !== null)
      .sort((a, b) => b.level - a.level || allyById(b.allyId).tier - allyById(a.allyId).tier);
    for (const unit of waiting) {
      if (this.board.length >= this.teamSize) break;
      const spot = this.freeSpotNearFire(unit.uid, avoid);
      if (!spot || this.place(unit.uid, spot) !== 'ok') continue;
      moved.push(unit);
    }
    return moved;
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
    const unit: Unit = { uid: onBoard.uid, allyId: onBoard.allyId, level: onBoard.level, copies: onBoard.copies };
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
    // Wie bei Auto-Battlern: ★ bringt den vollen Preis zurück, höhere Stufen etwas weniger.
    const cost = allyById(unit.allyId).cost;
    return Math.max(1, cost * unit.copies - (unit.level - 1));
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
    // In den ersten Wellen bleibt immer ein Funke übrig.
    const floor = this.wave < PROTECTED_WAVES ? 1 : 0;
    this.fire = Math.max(floor, this.fire - amount);
    if (this.fire === 0 && this.revivesUsed < this.mods.revives) {
      this.revivesUsed += 1;
      this.fire = 5;
      return true;
    }
    return false;
  }

  /** Öffnet die nächste Kiste: 3 Belohnungen zur Wahl, manchmal ist eine Waffe dabei (Goldkiste immer). */
  openChest(): { kind: ChestKind; choices: Loot[] } | null {
    const kind = this.chests.shift();
    if (!kind) return null;
    const choices: Loot[] = chestChoices(kind, this.wave, this.rng).map((item) => ({ item }));
    if (kind === 'gold' || this.rng() < WEAPON_CHEST_CHANCE) {
      const rarity = kind === 'gold' ? 'legendaer' : rollRarity(kind, this.wave, this.rng);
      choices[choices.length - 1] = { weapon: rollWeapon(rarity, this.rng) };
    }
    return { kind, choices };
  }

  /** Belohnung nehmen: Waffe wird ausgerüstet, Gegenstand kommt in den Rucksack (`replace` bei vollem Rucksack). */
  takeLoot(loot: Loot, replace?: number): boolean {
    if (loot.weapon) {
      this.equipWeapon(loot.weapon);
      return true;
    }
    return this.takeItem(loot.item, replace);
  }

  /** Waffe ausrüsten. Die alte wird für Glut verkauft. Gibt die Glut zurück. */
  equipWeapon(weapon: OwnedWeapon): number {
    const glut = this.weapon ? SELL_WEAPON_GLUT[this.weapon.rarity] : 0;
    this.glut += glut;
    this.weapon = weapon;
    return glut;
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
  endWave(): { reward: number; healed: number; income: number; interest: number; levelUps: number } {
    this.wave += 1;
    const reward = waveReward(this.wave);
    const bonus = this.interestOn ? interest(this.glut) : 0;
    const mods = this.mods;
    let healed = 0;
    let income = mods.incomePerWave;
    for (const u of this.board) {
      const ally: AllyType = allyById(u.allyId);
      const mul = u.level;
      if (ally.ability.kind === 'heal') healed += ally.ability.perWave * mul;
      if (ally.ability.kind === 'income') income += ally.ability.perWave * mul;
    }
    // Helfer-Bonus: das Feuer heilt nach jeder Welle
    healed += roleBonus('helfer', this.familyCounts());
    this.glut += reward + income + bonus;
    this.fire = Math.min(this.fireMax, this.fire + healed);
    const levelUps = this.gainExp(EXP_PER_WAVE);
    this.rollShop();
    return { reward, healed, income, interest: bonus, levelUps };
  }
}
