import { describe, expect, it } from 'vitest';
import { parseCreateAdminArgs } from './create-admin.js';

describe('parseCreateAdminArgs', () => {
  it('reads the email and name', () => {
    const parsed = parseCreateAdminArgs(['--email', 'Ana@Example.com', '--name', 'Ana Ivanova']);

    expect(parsed).toEqual({ ok: true, input: { email: 'Ana@Example.com', name: 'Ana Ivanova' } });
  });

  it.each([
    ['no arguments', []],
    ['a missing name', ['--email', 'ana@example.com']],
    ['an email that is not one', ['--email', 'ana', '--name', 'Ana']],
    ['a blank name', ['--email', 'ana@example.com', '--name', '  ']],
    ['an unknown option', ['--email', 'ana@example.com', '--name', 'Ana', '--role', 'admin']],
  ])('explains what is wrong with %s', (_name, argv) => {
    const parsed = parseCreateAdminArgs(argv);

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.message).toContain('--email <address> --name <name>');
    }
  });
});
