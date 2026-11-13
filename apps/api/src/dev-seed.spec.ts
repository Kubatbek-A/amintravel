import { describe, expect, it } from 'vitest';
import { seedAllowed } from './dev-seed.js';

describe('seedAllowed', () => {
  it('takes a local database whose name starts with amin_ui', () => {
    expect(seedAllowed('postgres://a:b@127.0.0.1:55432/amin_ui_1')).toBe(true);
    expect(seedAllowed('postgres://a:b@localhost:55432/amin_ui_20261113')).toBe(true);
  });

  it('refuses any other database', () => {
    expect(seedAllowed('postgres://a:b@127.0.0.1:55432/amin')).toBe(false);
    expect(seedAllowed('postgres://a:b@127.0.0.1:55432/amin_test_1')).toBe(false);
    expect(seedAllowed('postgres://a:b@127.0.0.1:55432/amin_ui')).toBe(false);
    expect(seedAllowed('postgres://a:b@127.0.0.1:55432/amin_uiprod')).toBe(false);
  });

  it('refuses a database on another host', () => {
    expect(seedAllowed('postgres://a:b@10.0.0.5/amin_ui_1')).toBe(false);
    expect(seedAllowed('postgres://a:b@db/amin')).toBe(false);
    expect(seedAllowed('postgres://a:b@db/amin_ui_1')).toBe(false);
    expect(seedAllowed('postgres://a:b@localhost.example.com/amin_ui_1')).toBe(false);
  });

  it('refuses a local address whose parameters send it to another host or database', () => {
    expect(seedAllowed('postgres://a:b@127.0.0.1/amin_ui_1?host=10.0.0.5')).toBe(false);
    expect(seedAllowed('postgres://a:b@localhost/amin_ui_1?hostaddr=10.0.0.5')).toBe(false);
    expect(seedAllowed('postgres://a:b@localhost/amin_ui_1?dbname=amin')).toBe(false);
    expect(seedAllowed('postgres://a:b@localhost,10.0.0.5/amin_ui_1')).toBe(false);
  });

  it('refuses what is not a URL', () => {
    expect(seedAllowed('')).toBe(false);
    expect(seedAllowed('amin_ui_1')).toBe(false);
  });
});
