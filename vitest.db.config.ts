import { execFileSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// Always the local stack, whatever .env.local points to: these tests wipe the app data.
const status = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const key = /^PUBLISHABLE_KEY="?([^"\n]+)/m.exec(status)?.[1]
if (!key) throw new Error('Start the local stack first: npx supabase start')

export default defineConfig({
  envDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['supabase/tests/**/*.test.ts'],
    env: { VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_PUBLISHABLE_KEY: key },
  },
})
