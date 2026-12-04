import type { KeyValueStore } from '../game/meta';

// Speicher im Browser (localStorage) für den Fortschritt über mehrere Runden.
// In manchen Browsern (privates Fenster, blockierte Daten) gibt es keinen Speicher:
// dann läuft das Spiel trotzdem, merkt sich aber nichts.

export function browserStore(): KeyValueStore | null {
  try {
    const store = window.localStorage;
    const probe = '__lagerfeuer_test__';
    store.setItem(probe, '1');
    store.removeItem(probe);
    return store;
  } catch {
    return null;
  }
}
