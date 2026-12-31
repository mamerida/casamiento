import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';

export default defineConfig({
  output: 'server',
  adapter: node({
    mode: 'standalone',
    // Corta los pedidos gigantes antes de que llenen la memoria. Alcanza para las 100.000 letras que acepta src/lib/http.ts.
    bodySizeLimit: 300_000,
  }),
  integrations: [react()],
  server: { port: 4380, host: true },
  devToolbar: { enabled: false },
});
