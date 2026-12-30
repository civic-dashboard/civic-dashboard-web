import { fileURLToPath } from 'url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@ml': fileURLToPath(new URL('./ml', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // Database tests run with `npm run test:db` (see vitest.db.config.ts).
    exclude: [...configDefaults.exclude, 'src/**/*.db.test.{ts,tsx}'],
    environment: 'node',
  },
});
