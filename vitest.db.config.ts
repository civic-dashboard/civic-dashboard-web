import { fileURLToPath } from 'url';
import { defineConfig } from 'vitest/config';

// Database tests share one database and clear it before each test,
// so the files run one at a time.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@ml': fileURLToPath(new URL('./ml', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.db.test.{ts,tsx}'],
    environment: 'node',
    setupFiles: ['src/database/testDbSetup.ts'],
    fileParallelism: false,
  },
});
