import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const host = process.env.TAURI_DEV_HOST

// `vite --mode web` builds for browsers; any other mode builds for Tauri.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The platform alias comes first: it is more specific than `@`.
    alias: [
      { find: '@/platform', replacement: path.resolve(__dirname, `./src/platform/${mode === 'web' ? 'web' : 'tauri'}.ts`) },
      { find: '@', replacement: path.resolve(__dirname, './src') },
    ],
  },
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    watch: { ignored: ['**/src-tauri/**'] },
  },
}))
