// In development, the site is served by Vite and the API / MCP by the server (`npm run dev:server`).
import { defineConfig } from 'vite';

const server = `http://localhost:${process.env.PORT ?? 3000}`;

export default defineConfig({
  server: {
    proxy: {
      '/api': server,
      '/mcp': server,
    },
  },
});
