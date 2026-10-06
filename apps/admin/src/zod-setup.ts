import * as z from 'zod';

// zod checks whether it may generate code with new Function() as soon as the first object schema is
// built, which happens while @amin/contracts loads. The page's CSP (script-src 'self') forbids
// that, and the browser reports a violation on every load. This module is imported first in
// main.tsx, so the setting is in place before any schema exists. Validation works the same.
z.config({ jitless: true });
