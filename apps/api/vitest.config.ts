import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'api',
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
    ],
  },
});
