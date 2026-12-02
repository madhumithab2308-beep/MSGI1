import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('scheduler')) {
              return 'react-vendor';
            }
            if (id.includes('@firebase/auth') || id.includes('firebase/auth')) {
              return 'firebase-auth';
            }
            if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) {
              return 'firebase-firestore';
            }
            if (id.includes('@firebase/functions') || id.includes('firebase/functions')) {
              return 'firebase-functions';
            }
            if (id.includes('@firebase/storage') || id.includes('firebase/storage')) {
              return 'firebase-storage';
            }
            if (id.includes('@firebase/app-check') || id.includes('firebase/app-check')) {
              return 'firebase-appcheck';
            }
            if (id.includes('firebase') || id.includes('@firebase')) {
              return 'firebase-core';
            }
            if (id.includes('lucide-react')) {
              return 'icons-vendor';
            }
            if (id.includes('zod')) {
              return 'validation-vendor';
            }
            if (id.includes('leaflet') || id.includes('react-leaflet')) {
              return 'map-vendor';
            }
            if (id.includes('recharts')) {
              return 'charts-vendor';
            }
          }
          return undefined;
        },
      },
    },
  },
});
