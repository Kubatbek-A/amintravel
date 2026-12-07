import { describe, expect, it } from 'vitest';
import { parseCreateAdminArgs } from './create-admin.js';

describe('parseCreateAdminArgs', () => {
  it('reads the username, lower-cased, and the name', () => {
    const parsed = parseCreateAdminArgs(['--username', ' Ana.Ivanova ', '--name', 'Ana Ivanova']);

    expect(parsed).toEqual({ ok: true, input: { username: 'ana.ivanova', name: 'Ana Ivanova' } });
  });

  it.each([
    ['no arguments', []],
    ['a missing name', ['--username', 'ana']],
    ['a username against the rule', ['--username', 'ana@example.com', '--name', 'Ana']],
    ['a username too short', ['--username', 'an', '--name', 'Ana']],
    ['the email of before', ['--email', 'ana@example.com', '--name', 'Ana']],
    ['a blank name', ['--username', 'ana', '--name', '  ']],
    ['an unknown option', ['--username', 'ana', '--name', 'Ana', '--role', 'admin']],
  ])('explains what is wrong with %s', (_name, argv) => {
    const parsed = parseCreateAdminArgs(argv);

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.message).toContain('--username <username> --name <name>');
    }
  });
});
