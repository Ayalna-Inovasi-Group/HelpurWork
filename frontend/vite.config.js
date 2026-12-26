import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const API_TARGET = process.env.VITE_API_PROXY || 'http://localhost:8787';
const API_HOST = API_TARGET.replace(/^https?:\/\//, '');

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: API_TARGET,
        changeOrigin: true,
        configure: (proxy) => {
          // Backend mati → Vite default mengembalikan 500 tanpa pesan. Ganti dengan
          // JSON yang jelas agar UI menampilkan penyebabnya, bukan "Permintaan gagal (500)".
          proxy.on('error', (err, req, res) => {
            const down = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH'].includes(err.code);
            const status = down ? 503 : 502;
            const payload = {
              error: down
                ? `Backend API belum berjalan di ${API_HOST}. Jalankan \`npm run dev\` di root proyek (atau \`npm run dev:api\` di folder backend), lalu coba lagi.`
                : `Gagal menghubungi backend API (${err.code || err.message}).`,
              code: down ? 'BACKEND_OFFLINE' : 'BACKEND_UNREACHABLE',
              detail: err.code || err.message,
            };
            if (res && typeof res.writeHead === 'function' && !res.headersSent) {
              res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify(payload));
            } else if (res && typeof res.end === 'function' && !res.headersSent) {
              res.statusCode = status;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify(payload));
            }
          });
        },
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});

