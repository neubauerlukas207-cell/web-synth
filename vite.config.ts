/// <reference types="vitest/config" />
import { defineConfig } from 'vite'

export default defineConfig({
  // GitHub Pages servíruje projekt pod /web-synth/ – stejnou cestu používá i lokální preview a e2e testy
  base: '/web-synth/',
  build: {
    target: 'es2022',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
