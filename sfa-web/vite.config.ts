import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        // In the Kiri container the backend is reachable by service name.
        target: process.env.VITE_API_TARGET || 'http://localhost:3004',
        changeOrigin: true,
      },
    },
  },
})