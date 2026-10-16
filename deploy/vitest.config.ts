import { defineProject } from 'vitest/config';

// The deploy scripts, run by bash against fakes of docker, flock, curl, crontab and df (test/fakes).
export default defineProject({
  test: {
    name: 'deploy',
    include: ['test/**/*.spec.ts'],
    // Each test runs a script a few times; a slow machine needs more than the default 5 s.
    testTimeout: 60_000,
  },
});
