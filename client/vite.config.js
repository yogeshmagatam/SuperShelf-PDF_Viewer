import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';

export default defineConfig({
  plugins: [
    react(),
    // Uploads source maps to Sentry during the image build (when SENTRY_AUTH_TOKEN is provided),
    // then deletes them so they are never served to the public.
    ...(process.env.SENTRY_AUTH_TOKEN
      ? [
          sentryVitePlugin({
            org: process.env.SENTRY_ORG,
            project: process.env.SENTRY_CLIENT_PROJECT,
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: process.env.RELEASE },
            sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] }
          })
        ]
      : [])
  ],
  build: { sourcemap: process.env.SENTRY_AUTH_TOKEN ? 'hidden' : false },
  server: {
    port: 5173,
    host: true,
    allowedHosts: ['upturned-grab-sulphuric.ngrok-free.dev', '.ngrok-free.dev', '.ngrok-free.app', '.ngrok.io'],
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      },
      '/legal': {
        target: 'http://localhost:4000',
        changeOrigin: true
      },
      '/runtime-config.js': {
        target: 'http://localhost:4000',
        changeOrigin: true
      },
      '/sdk': {
        target: 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
});
