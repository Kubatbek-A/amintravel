import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

/** What Node itself reads for every request it makes: refused when it would send one astray. */
describe('the environment of the requests the processes make', () => {
  it.each([
    ['NODE_TLS_REJECT_UNAUTHORIZED', '0'],
    ['NODE_USE_ENV_PROXY', '1'],
    // The flags of the processes go on their command line (compose.yaml), never here: this one
    // would bring the proxy, other root certificates or other code in (stage 6, part 3).
    ['NODE_OPTIONS', '--use-env-proxy'],
    ['NODE_OPTIONS', '--max-old-space-size=256'],
    ['NODE_EXTRA_CA_CERTS', '/etc/ssl/extra.pem'],
  ])('refuses %s, naming it without its value', (name, value) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, [name]: `${value}LEAKCHECK` });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain(name);
    expect(message).not.toContain('LEAKCHECK');
    expect(() => loadConfig({ DATABASE_URL, [name]: value })).toThrow(name);
  });

  it('takes the check of certificates left on, and empty values', () => {
    expect(() =>
      loadConfig({ DATABASE_URL, NODE_TLS_REJECT_UNAUTHORIZED: '1', NODE_USE_ENV_PROXY: '' }),
    ).not.toThrow();
    expect(() =>
      loadConfig({
        DATABASE_URL,
        NODE_TLS_REJECT_UNAUTHORIZED: '',
        NODE_USE_ENV_PROXY: '',
        NODE_OPTIONS: '',
        NODE_EXTRA_CA_CERTS: '',
      }),
    ).not.toThrow();
  });
});
