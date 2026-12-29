import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages, Vercel or a plain zip download.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
