// Alle Verbündeten. Jeder gehört zu einer Familie (Menschen, Tiere, Gebäude).
// Familien geben Boni, wenn man genug davon aufstellt (siehe traits.ts).

export type Family = 'menschen' | 'tiere' | 'gebaeude';

export type AllyAbility =
  | { kind: 'attack' }
  | { kind: 'heal'; perWave: number } // heilt das Lagerfeuer nach jeder Welle
  | { kind: 'income'; perWave: number }; // bringt nach jeder Welle extra Glut

export interface AllyType {
  id: string;
  name: string;
  family: Family;
  letter: string; // Platzhalter-Symbol bis echte Grafik da ist
  cost: number;
  range: number;
  damage: number;
  cooldownMs: number;
  ability: AllyAbility;
  text: string;
}

export const FAMILY_NAMES: Record<Family, string> = {
  menschen: 'Menschen',
  tiere: 'Tiere',
  gebaeude: 'Gebäude',
};

export const FAMILY_COLORS: Record<Family, number> = {
  menschen: 0x4f8fe0,
  tiere: 0xd98b3a,
  gebaeude: 0x9aa3b5,
};

export const ALLIES: readonly AllyType[] = [
  { id: 'bogen', name: 'Bogenschützin', family: 'menschen', letter: 'B', cost: 3, range: 230, damage: 10, cooldownMs: 800, ability: { kind: 'attack' }, text: 'Schießt weit.' },
  { id: 'speer', name: 'Speerträger', family: 'menschen', letter: 'S', cost: 3, range: 125, damage: 18, cooldownMs: 900, ability: { kind: 'attack' }, text: 'Sticht kräftig zu.' },
  { id: 'heilerin', name: 'Kräuterheilerin', family: 'menschen', letter: 'H', cost: 4, range: 150, damage: 5, cooldownMs: 1000, ability: { kind: 'heal', perWave: 2 }, text: 'Heilt das Feuer nach jeder Welle.' },
  { id: 'wolf', name: 'Wolf', family: 'tiere', letter: 'W', cost: 3, range: 105, damage: 20, cooldownMs: 650, ability: { kind: 'attack' }, text: 'Schnell und bissig.' },
  { id: 'eule', name: 'Eule', family: 'tiere', letter: 'E', cost: 3, range: 270, damage: 6, cooldownMs: 550, ability: { kind: 'attack' }, text: 'Sieht alles, pickt oft.' },
  { id: 'baer', name: 'Bär', family: 'tiere', letter: 'Ä', cost: 4, range: 95, damage: 42, cooldownMs: 1400, ability: { kind: 'attack' }, text: 'Langsam, aber stark.' },
  { id: 'turm', name: 'Wachturm', family: 'gebaeude', letter: 'T', cost: 4, range: 310, damage: 14, cooldownMs: 1100, ability: { kind: 'attack' }, text: 'Sehr große Reichweite.' },
  { id: 'brunnen', name: 'Glutbrunnen', family: 'gebaeude', letter: 'G', cost: 3, range: 0, damage: 0, cooldownMs: 0, ability: { kind: 'income', perWave: 2 }, text: 'Bringt nach jeder Welle 2 Glut.' },
];

export function allyById(id: string): AllyType {
  const ally = ALLIES.find((a) => a.id === id);
  if (!ally) throw new Error(`Unbekannter Verbündeter: ${id}`);
  return ally;
}
