import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Relative base: the app works from any address (its own domain, a sub-path, pages.dev).
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
