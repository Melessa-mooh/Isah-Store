import { googleAuth } from './server/google-auth.mjs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      {
        name: 'isah-google-auth',
        configureServer(server) { server.middlewares.use(googleAuth(env)) },
        configurePreviewServer(server) { server.middlewares.use(googleAuth(env)) },
      },
    ],
    server: {
      host: '127.0.0.1',
      proxy: { '/api': { target: env.API_PROXY_TARGET || 'http://localhost:8080', changeOrigin: true } },
    },
  }
})
