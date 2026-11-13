import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [react()],
  resolve: { conditions: ['@amin/source', ...defaultClientConditions] },
  test: {
    name: 'admin',
    include: ['src/**/*.spec.{ts,tsx}'],
    environment: 'happy-dom',
    setupFiles: ['src/test/setup.ts'],
    // A test waits up to 5 s for what it finds (src/test/setup.ts); a few such waits fit in one.
    testTimeout: 20_000,
  },
});
