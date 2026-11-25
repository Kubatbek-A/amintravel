import { InstagramCallError, InstagramClient } from './channels/instagram/instagram-client.js';
import { ZernioCallError, ZernioClient } from './channels/instagram/zernio-client.js';
import { instagramConfigOf, loadConfigOrExit, zernioConfigOf } from './config/config.js';

// The check of Instagram's connection (stage 7, the quick test), in the worker's container:
// `docker compose exec -T worker node dist/instagram-probe.js [--subscribe]`. Prints whether the
// configuration is complete, then the HTTP status and Meta's code of `GET /<account>?fields=username`
// (the account's own username: the owner's) and of `GET /<account>/subscribed_apps` (the subscribed
// fields); with `--subscribe`, `POST /<account>/subscribed_apps?subscribed_fields=messages` first.
// Never the token or anything of a customer. Exit code 1: a call failed or the configuration is
// incomplete. With Zernio configured (ZERNIO_*): the provider, whether the key is accepted (the
// HTTP status only) and the Instagram accounts connected in Zernio with their ids and usernames
// (the owner's own). Never the key.
const config = loadConfigOrExit();
const instagram = instagramConfigOf(config);
const write = (line: string) => process.stdout.write(`${line}\n`);
const failure = (error: unknown) =>
  error instanceof InstagramCallError
    ? `failed: ${error.status === undefined ? 'no answer' : `HTTP ${error.status}`}` +
      (error.metaCode === undefined ? '' : `, code ${error.metaCode}`) +
      (error.metaSubcode === undefined ? '' : `/${error.metaSubcode}`)
    : 'failed: no answer';

const zernio = zernioConfigOf(config);

if (zernio !== undefined) {
  write('provider: zernio');
  write(
    `allowed usernames: ${zernio.allowedUsernames === 'all' ? 'all (*)' : zernio.allowedUsernames.length}`,
  );
  // The account is the database's since stage 10, part 29 («Каналы» → Instagram): the variable is
  // only what the first start moved there.
  write(`ZERNIO_ACCOUNT_ID: ${zernio.accountId ?? '(unset)'}`);
  const client = new ZernioClient({
    apiKey: zernio.apiKey,
    accountId: () => Promise.resolve(zernio.accountId ?? null),
  });
  try {
    const accounts = await client.instagramAccounts(AbortSignal.timeout(10_000));
    write('api key: accepted');
    write(`instagram accounts: ${accounts.length}`);
    for (const account of accounts) {
      write(`  ${account.id} ${account.username ?? '(no username)'}`);
    }
    if (
      zernio.accountId !== undefined &&
      !accounts.some((account) => account.id === zernio.accountId)
    ) {
      write('warning: the configured account id is not among them');
      process.exitCode = 1;
    }
  } catch (error) {
    write(
      `api key: ${error instanceof ZernioCallError && error.status !== undefined ? `HTTP ${error.status}` : 'no answer'}`,
    );
    process.exitCode = 1;
  }
} else if (instagram === undefined) {
  write('provider: none');
  write('configuration: incomplete (INSTAGRAM_APP_SECRET, INSTAGRAM_VERIFY_TOKEN,');
  write('  INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_ACCOUNT_ID must all be set)');
  process.exitCode = 1;
} else {
  write('provider: meta');
  write('configuration: complete');
  write(`graph: ${instagram.graphUrl}`);
  write(
    `allowed usernames: ${instagram.allowedUsernames === 'all' ? 'all (*)' : instagram.allowedUsernames.length}`,
  );
  const client = new InstagramClient({
    graphUrl: instagram.graphUrl,
    accessToken: instagram.accessToken,
    accountId: instagram.accountId,
  });
  const signal = () => AbortSignal.timeout(10_000);
  if (process.argv.includes('--subscribe')) {
    try {
      await client.subscribeMessages(signal());
      write('subscribe messages: ok');
    } catch (error) {
      write(`subscribe messages: ${failure(error)}`);
      process.exitCode = 1;
    }
  }
  try {
    const username = await client.accountUsername(signal());
    write(`account: ok, username ${username ?? '(none given)'}`);
  } catch (error) {
    write(`account: ${failure(error)}`);
    process.exitCode = 1;
  }
  try {
    const fields = await client.subscribedFields(signal());
    write(`subscribed fields: ${fields.length === 0 ? '(none)' : fields.join(', ')}`);
  } catch (error) {
    write(`subscribed fields: ${failure(error)}`);
    process.exitCode = 1;
  }
}
