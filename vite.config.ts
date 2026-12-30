import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/morbital-icon.svg'],
      manifest: {
        name: 'Open Morbital',
        short_name: 'Morbital',
        description: 'A local retro-wave music player for online and offline listening.',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#14110d',
        background_color: '#0a0807',
        icons: [
          {
            src: '/icons/morbital-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        // Take over immediately when a new version is deployed — no need to
        // close all tabs first. The app listens for controllerchange and reloads.
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,ico,svg,woff2}'],
        globIgnores: ['**/ffmpeg-core*'],
        runtimeCaching: [
          {
            // The converter is large: kept after its first use, not before.
            urlPattern: /\/assets\/ffmpeg-core[^/]*\.(js|wasm)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'converter-cache', expiration: { maxEntries: 4 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
