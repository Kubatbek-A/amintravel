import * as z from 'zod';

// zod checks whether it may generate code with new Function() as soon as the first object schema is
// built. The page's CSP (script-src 'self') forbids that, and the browser reports a violation on
// every load. Validation works the same without it.
//
// The build sends every `import ... from 'zod'` of the panel and of @amin/contracts here instead of
// to zod (vite.config.ts), so this module is a dependency of every module that builds a schema and
// runs before each of them, however the build splits the code into chunks. Only this module
// imports zod itself. scripts/check-no-eval.ts checks the built chunks.
z.config({ jitless: true });

export * from 'zod';
export { default } from 'zod';
