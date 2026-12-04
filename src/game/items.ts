import type { Family } from './allies';
import type { AuraEffect } from './heroes';
import { shuffle, type Rng } from './rng';

// Gegenstände: Gegner lassen manchmal Kisten fallen, Bosse immer eine Goldkiste.
// Am Ende der Welle zeigt jede Kiste 3 Gegenstände, man wählt einen davon.
// Gegenstände kommen in den Rucksack des Helden (6 Plätze) und wirken auf das ganze Lager.
// Fair: nur im Spiel verdient, nie für Geld, und der Inhalt ist vor der Wahl sichtbar.

export type Rarity = 'gewoehnlich' | 'ungewoehnlich' | 'selten' | 'episch' | 'legendaer';

export const RARITIES: readonly Rarity[] = ['gewoehnlich', 'ungewoehnlich', 'selten', 'episch', 'legendaer'];

export const RARITY_NAMES: Record<Rarity, string> = {
  gewoehnlich: 'Gewöhnlich',
  ungewoehnlich: 'Ungewöhnlich',
  selten: 'Selten',
  episch: 'Episch',
  legendaer: 'Legendär',
};

export const RARITY_COLORS: Record<Rarity, number> = {
  gewoehnlich: 0xb8c0cc,
  ungewoehnlich: 0x5fd068,
  selten: 0x4fa3ff,
  episch: 0xb36bff,
  legendaer: 0xffb627,
};

/** Wie stark ein Gegenstand je Stufe ist (Faktor auf den Grundwert). */
export const RARITY_POWER: Record<Rarity, number> = { gewoehnlich: 1, ungewoehnlich: 1.5, selten: 2.2, episch: 3.2, legendaer: 4.5 };

export const BACKPACK_SIZE = 6;
/** So viel Glut bekommt man, wenn man einen Gegenstand aus dem Rucksack wirft. */
export const SELL_ITEM_GLUT: Record<Rarity, number> = { gewoehnlich: 1, ungewoehnlich: 2, selten: 3, episch: 5, legendaer: 8 };

/** Alle Boni, die Gegenstände geben können. Werte addieren sich. */
export interface Modifiers {
  damage: number; // +x für alle
  familyDamage: Record<Family, number>;
  speed: number; // schnellere Angriffe
  range: number;
  auraRadius: number;
  heroSpeed: number;
  specialCooldown: number; // -x Abklingzeit
  fireMax: number; // mehr Feuer
  incomePerWave: number; // Glut nach jeder Welle
  chestChance: number; // höhere Chance auf Kisten
  mergeNeeds: number; // wie viele gleiche zum Verschmelzen nötig sind
  extraFamily: number; // zählt als +x Verbündete jeder Familie
  revives: number; // Feuer geht einmal nicht aus
  // Ab hier: kommen vor allem von Heldenstufen und der Werkstatt (rundenübergreifend)
  heroDamage: number; // +x Schaden für den Helden selbst
  turretDamage: number; // +x Schaden für die Funkenschleuder am Lagerfeuer
  startGlut: number; // mehr Glut zum Start einer Runde
  heroSplash: number; // Heldenangriffe treffen auch Gegner in diesem Umkreis (0 = aus)
  specialHeal: number; // Fähigkeit heilt das Feuer um so viel
  auraExtra: AuraEffect[]; // zusätzliche Wirkungen der Aura
}

export function emptyModifiers(): Modifiers {
  return {
    damage: 0,
    familyDamage: { menschen: 0, tiere: 0, gebaeude: 0 },
    speed: 0,
    range: 0,
    auraRadius: 0,
    heroSpeed: 0,
    specialCooldown: 0,
    fireMax: 0,
    incomePerWave: 0,
    chestChance: 0,
    mergeNeeds: 3,
    extraFamily: 0,
    revives: 0,
    heroDamage: 0,
    turretDamage: 0,
    startGlut: 0,
    heroSplash: 0,
    specialHeal: 0,
    auraExtra: [],
  };
}

export interface ItemType {
  id: string;
  name: string;
  letter: string;
  /** Nur in diesen Stufen erhältlich. Ohne Angabe: in allen Stufen, Wert wächst mit der Stufe. */
  only?: Rarity;
  base: number; // Grundwert bei „gewöhnlich“
  apply(m: Modifiers, value: number): void;
  text(value: number): string;
}

const pct = (v: number) => `${Math.round(v * 100)} %`;

export const ITEMS: readonly ItemType[] = [
  { id: 'schleifstein', name: 'Schleifstein', letter: 'S', base: 0.06, apply: (m, v) => (m.damage += v), text: (v) => `Alle machen ${pct(v)} mehr Schaden.` },
  { id: 'jagdhorn', name: 'Jagdhorn', letter: 'J', base: 0.06, apply: (m, v) => (m.speed += v), text: (v) => `Alle greifen ${pct(v)} schneller an.` },
  { id: 'fernrohr', name: 'Fernrohr', letter: 'F', base: 0.05, apply: (m, v) => (m.range += v), text: (v) => `Alle haben ${pct(v)} mehr Reichweite.` },
  { id: 'wappen', name: 'Dorfwappen', letter: 'W', base: 0.1, apply: (m, v) => (m.familyDamage.menschen += v), text: (v) => `Menschen machen ${pct(v)} mehr Schaden.` },
  { id: 'honig', name: 'Honigtopf', letter: 'H', base: 0.1, apply: (m, v) => (m.familyDamage.tiere += v), text: (v) => `Tiere machen ${pct(v)} mehr Schaden.` },
  { id: 'baukasten', name: 'Baukasten', letter: 'B', base: 0.1, apply: (m, v) => (m.familyDamage.gebaeude += v), text: (v) => `Gebäude machen ${pct(v)} mehr Schaden.` },
  { id: 'gluehglas', name: 'Glühwürmchen-Glas', letter: 'A', base: 0.08, apply: (m, v) => (m.auraRadius += v), text: (v) => `Die Aura des Helden ist ${pct(v)} größer.` },
  { id: 'socken', name: 'Warme Socken', letter: 'O', base: 0.08, apply: (m, v) => (m.heroSpeed += v), text: (v) => `Der Held läuft ${pct(v)} schneller.` },
  { id: 'sanduhr', name: 'Sanduhr', letter: 'U', base: 0.07, apply: (m, v) => (m.specialCooldown += v), text: (v) => `Die Fähigkeit lädt ${pct(v)} schneller.` },
  { id: 'holz', name: 'Trockenes Holz', letter: 'T', base: 2, apply: (m, v) => (m.fireMax += Math.round(v)), text: (v) => `Das Feuer hält ${Math.round(v)} Treffer mehr aus.` },
  { id: 'beutel', name: 'Glutbeutel', letter: 'G', base: 1, apply: (m, v) => (m.incomePerWave += Math.round(v)), text: (v) => `+${Math.round(v)} Glut nach jeder Welle.` },
  { id: 'kleeblatt', name: 'Kleeblatt', letter: 'K', base: 0.01, apply: (m, v) => (m.chestChance += v), text: (v) => `Gegner lassen öfter Kisten fallen (+${pct(v)}).` },
  // Besondere Gegenstände mit fester Stufe
  { id: 'trommel', name: 'Trommel des Mutes', letter: 'D', only: 'episch', base: 0.5, apply: (m, v) => (m.specialCooldown += v), text: () => 'Die Fähigkeit lädt doppelt so schnell.' },
  { id: 'zwillingsfeder', name: 'Zwillingsfeder', letter: 'Z', only: 'episch', base: 0, apply: (m) => (m.mergeNeeds = 2), text: () => 'Verschmelzen braucht nur 2 statt 3 gleiche.' },
  { id: 'ewigeflamme', name: 'Ewige Flamme', letter: 'E', only: 'legendaer', base: 0, apply: (m) => (m.revives += 1), text: () => 'Einmal pro Runde geht das Feuer nicht aus, sondern brennt mit 5 wieder auf.' },
  { id: 'krone', name: 'Krone des Lagers', letter: 'K', only: 'legendaer', base: 0, apply: (m) => (m.extraFamily += 1), text: () => 'Zählt als +1 Verbündeter jeder Familie für die Familien-Boni.' },
];

export interface OwnedItem {
  itemId: string;
  rarity: Rarity;
}

export function itemById(id: string): ItemType {
  const item = ITEMS.find((i) => i.id === id);
  if (!item) throw new Error(`Unbekannter Gegenstand: ${id}`);
  return item;
}

export function itemValue(owned: OwnedItem): number {
  const item = itemById(owned.itemId);
  return item.only ? item.base : item.base * RARITY_POWER[owned.rarity];
}

export function itemText(owned: OwnedItem): string {
  return itemById(owned.itemId).text(itemValue(owned));
}

export function modifiersFor(items: readonly OwnedItem[], base: Modifiers = emptyModifiers()): Modifiers {
  const m: Modifiers = { ...base, familyDamage: { ...base.familyDamage }, auraExtra: [...base.auraExtra] };
  for (const owned of items) itemById(owned.itemId).apply(m, itemValue(owned));
  return m;
}

export type ChestKind = 'holz' | 'gold';

export const CHEST_NAMES: Record<ChestKind, string> = { holz: 'Holzkiste', gold: 'Goldkiste' };

/** Grundchance, dass ein normaler Gegner eine Kiste fallen lässt. */
export const CHEST_CHANCE = 0.02;

/** Welche Stufe in einer Kiste steckt. Je später die Welle, desto besser. */
export function rollRarity(kind: ChestKind, wave: number, rng: Rng): Rarity {
  if (kind === 'gold') return 'legendaer';
  const r = rng();
  const late = Math.min(1, wave / 20); // 0 am Anfang, 1 am Ende
  if (r < 0.5 - 0.3 * late) return 'gewoehnlich';
  if (r < 0.8 - 0.25 * late) return 'ungewoehnlich';
  if (wave < 3) return 'ungewoehnlich';
  if (r < 0.95 - 0.1 * late) return 'selten';
  if (wave < 8) return 'selten';
  return r < 0.995 ? 'episch' : 'legendaer';
}

/** Kiste öffnen: 3 verschiedene Gegenstände derselben Stufe zur Auswahl. */
export function chestChoices(kind: ChestKind, wave: number, rng: Rng): OwnedItem[] {
  const rarity = rollRarity(kind, wave, rng);
  const fitting = ITEMS.filter((i) => !i.only || i.only === rarity);
  // Besondere Gegenstände dieser Stufe zuerst anbieten, damit man sie auch sieht.
  const special = shuffle(fitting.filter((i) => i.only), rng);
  const normal = shuffle(fitting.filter((i) => !i.only), rng);
  return [...special.slice(0, 1), ...normal]
    .slice(0, 3)
    .map((i) => ({ itemId: i.id, rarity }));
}
