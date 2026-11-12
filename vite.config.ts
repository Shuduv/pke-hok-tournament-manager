import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['branding/hok-logo.png', 'icons/icon-192.png', 'icons/icon-512.png'],
    manifest: {
      name: 'PKE HÖK Tournament Manager', short_name: 'HÖK Tournament',
      description: 'PKE HÖK bajnokságkezelő', lang: 'hu', start_url: '/', scope: '/', display: 'standalone',
      background_color: '#f5f1ee', theme_color: '#07599b',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
      ]
    },
    workbox: { navigateFallback: '/index.html', globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] }
  })]
})
