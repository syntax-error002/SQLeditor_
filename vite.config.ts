import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the same build works on GitHub Pages (/<repo>/), Vercel or any static host.
  base: './',
  test: {
    environment: 'node',
  },
})
