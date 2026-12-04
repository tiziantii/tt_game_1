import { describe, expect, it } from 'vitest';
import { ALLY_UNLOCK_PRICE, STARTER_ALLIES } from '../allies';
import {
  ARMORY_SIZE,
  availableAllies,
  emptyMeta,
  interestUnlocked,
  loadMeta,
  lockUnlocked,
  markSeen,
  nightFor,
  saveMeta,
  storeWeapon,
  takeWeapon,
  unlockAlly,
} from '../meta';
import type { OwnedWeapon } from '../weapons';

// Schritt-für-Schritt-Freischaltungen, Verbündete freischalten und Waffenkammer.

const sword: OwnedWeapon = { typeId: 'schwert', rarity: 'selten', bonuses: [{ stat: 'damage', value: 0.2 }] };
const bow: OwnedWeapon = { typeId: 'bogen', rarity: 'gewoehnlich', bonuses: [{ stat: 'damage', value: 0.05 }] };

function memoryStore() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('Schritt für Schritt', () => {
  it('Schloss ab Runde 2, Zinsen ab Runde 3, lange Nacht erst nach dem ersten Sieg', () => {
    const meta = emptyMeta();
    expect(lockUnlocked(meta)).toBe(false);
    expect(interestUnlocked(meta)).toBe(false);
    meta.stats.runs = 1;
    expect(lockUnlocked(meta)).toBe(true);
    expect(interestUnlocked(meta)).toBe(false);
    meta.stats.runs = 2;
    expect(interestUnlocked(meta)).toBe(true);
    meta.night = 'lang';
    expect(nightFor(meta)).toBe('kurz');
    meta.stats.wins = 1;
    expect(nightFor(meta)).toBe('lang');
  });

  it('eine „Neu!“-Karte kommt nur einmal', () => {
    const meta = emptyMeta();
    expect(markSeen(meta, 'enemy.brummer')).toBe(true);
    expect(markSeen(meta, 'enemy.brummer')).toBe(false);
  });
});

describe('Verbündete freischalten', () => {
  it('am Anfang nur die 6 Start-Verbündeten', () => {
    expect(availableAllies(emptyMeta()).sort()).toEqual([...STARTER_ALLIES].sort());
  });

  it('kostet Mondsteine und bleibt freigeschaltet', () => {
    const meta = emptyMeta();
    expect(unlockAlly(meta, 'baer')).toBe(false); // zu wenig Mondsteine
    meta.mondsteine = 50;
    expect(unlockAlly(meta, 'baer')).toBe(true);
    expect(meta.mondsteine).toBe(50 - ALLY_UNLOCK_PRICE.baer);
    expect(unlockAlly(meta, 'baer')).toBe(false); // schon da
    expect(unlockAlly(meta, 'bogen')).toBe(false); // Start-Verbündeter
    expect(availableAllies(meta)).toContain('baer');
  });

  it('jeder Nicht-Start-Verbündete hat einen Preis', () => {
    const meta = emptyMeta();
    meta.mondsteine = 1000;
    for (const id of Object.keys(ALLY_UNLOCK_PRICE)) expect(unlockAlly(meta, id)).toBe(true);
    expect(availableAllies(meta).length).toBe(STARTER_ALLIES.length + Object.keys(ALLY_UNLOCK_PRICE).length);
  });
});

describe('Waffenkammer', () => {
  it('hebt bis zu 3 Waffen auf, danach nur durch Austauschen', () => {
    const meta = emptyMeta();
    for (let i = 0; i < ARMORY_SIZE; i++) expect(storeWeapon(meta, bow)).toBe(true);
    expect(storeWeapon(meta, sword)).toBe(false);
    expect(storeWeapon(meta, sword, 1)).toBe(true);
    expect(meta.armory[1]).toEqual(sword);
  });

  it('mitgenommene Waffe ist aus der Kammer weg', () => {
    const meta = emptyMeta();
    storeWeapon(meta, sword);
    storeWeapon(meta, bow);
    expect(takeWeapon(meta, 0)).toEqual(sword);
    expect(meta.armory).toEqual([bow]);
    expect(takeWeapon(meta, 5)).toBeNull();
  });

  it('wird gespeichert und geladen, kaputte Einträge fliegen raus', () => {
    const store = memoryStore();
    const meta = emptyMeta();
    storeWeapon(meta, sword);
    meta.unlockedAllies = ['baer'];
    meta.seen = ['sys.chest'];
    meta.night = 'lang';
    saveMeta(store, meta);
    const raw = JSON.parse(store.getItem('lagerfeuer-helden-fortschritt')!);
    raw.armory.push({ typeId: 'laserschwert', rarity: 'episch', bonuses: [] });
    raw.unlockedAllies.push('drache');
    store.setItem('lagerfeuer-helden-fortschritt', JSON.stringify(raw));
    const loaded = loadMeta(store);
    expect(loaded.armory).toEqual([sword]);
    expect(loaded.unlockedAllies).toEqual(['baer']);
    expect(loaded.seen).toEqual(['sys.chest']);
    expect(loaded.night).toBe('lang');
  });

  it('alte Spielstände ohne die neuen Felder laden ohne Fehler', () => {
    const store = memoryStore();
    store.setItem('lagerfeuer-helden-fortschritt', JSON.stringify({ version: 1, mondsteine: 7, stats: { runs: 3, bestWave: 6, wins: 0 } }));
    const loaded = loadMeta(store);
    expect(loaded.mondsteine).toBe(7);
    expect(loaded.armory).toEqual([]);
    expect(loaded.night).toBe('kurz');
  });
});
