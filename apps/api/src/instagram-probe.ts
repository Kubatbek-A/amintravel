import { InstagramCallError, InstagramClient } from './channels/instagram/instagram-client.js';
import { instagramConfigOf, loadConfigOrExit } from './config/config.js';

// The check of Instagram's connection (stage 7, the quick test), in the worker's container:
// `docker compose exec -T worker node dist/instagram-probe.js [--subscribe]`. Prints whether the
// configuration is complete, then the HTTP status and Meta's code of `GET /<account>?fields=username`
// (the account's own username: the owner's) and of `GET /<account>/subscribed_apps` (the subscribed
// fields); with `--subscribe`, `POST /<account>/subscribed_apps?subscribed_fields=messages` first.
// Never the token or anything of a customer. Exit code 1: a call failed or the configuration is
// incomplete.
const config = loadConfigOrExit();
const instagram = instagramConfigOf(config);
const write = (line: string) => process.stdout.write(`${line}\n`);
const failure = (error: unknown) =>
  error instanceof InstagramCallError
    ? `failed: ${error.status === undefined ? 'no answer' : `HTTP ${error.status}`}` +
      (error.metaCode === undefined ? '' : `, code ${error.metaCode}`) +
      (error.metaSubcode === undefined ? '' : `/${error.metaSubcode}`)
    : 'failed: no answer';

if (instagram === undefined) {
  write('configuration: incomplete (INSTAGRAM_APP_SECRET, INSTAGRAM_VERIFY_TOKEN,');
  write('  INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_ACCOUNT_ID must all be set)');
  process.exitCode = 1;
} else {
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
