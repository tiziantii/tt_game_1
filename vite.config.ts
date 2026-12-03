import { defineConfig } from 'vite';

// base: './' sorgt dafür, dass das Spiel auch unter
// https://tiziantii.github.io/tt_game_1/ (GitHub Pages) richtig lädt.
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 2000,
  },
});
