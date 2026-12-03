import { describe, expect, it } from 'vitest';
import { allSpriteKeys } from '../sprites';

// Prüft: Hat jede Figur aus den Spieldaten ein Pixel-Bild?
// Wer einen neuen Helden, Verbündeten oder Gegner einträgt, merkt hier sofort,
// dass noch das PNG in public/assets/sprites/ fehlt.
const files = Object.keys(import.meta.glob('../../../public/assets/sprites/*.png')).map((f) => f.split('/').pop()!.replace('.png', ''));

describe('Pixel-Figuren', () => {
  it('findet die Bilder', () => {
    expect(files.length).toBeGreaterThan(20);
  });
  it('jede Figur hat ein Bild', () => {
    expect(allSpriteKeys().filter((key) => !files.includes(key))).toEqual([]);
  });
});
