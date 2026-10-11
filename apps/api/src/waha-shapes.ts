import {
  parseShapeArgs,
  SHAPES_PATH,
  shapeRequest,
} from './channels/whatsapp/event-shapes-command.js';
import { loadConfigOrExit } from './config/config.js';

// The capture of the shapes of WAHA's webhooks (stage 3, part 4), inside the web container:
// `docker compose exec -T web node dist/waha-shapes.js on [minutes] | off | show`. It asks the web
// process of this container (127.0.0.1), signed with WAHA_WEBHOOK_HMAC_KEY, and prints its answer:
// shapes, never a number or a text. Exit code 1 when the web process refused or did not answer.
const parsed = parseShapeArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(1);
}
const config = loadConfigOrExit();
const key = config.WAHA_WEBHOOK_HMAC_KEY;
if (key === undefined) {
  process.stderr.write('WAHA_WEBHOOK_HMAC_KEY is not set: the web process takes no command\n');
  process.exit(1);
}
const { body, headers } = shapeRequest(parsed.command, key);
try {
  const response = await fetch(`http://127.0.0.1:${config.PORT}${SHAPES_PATH}`, {
    method: 'POST',
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) {
    process.stdout.write(`${JSON.stringify(await response.json(), null, 2)}\n`);
  } else {
    process.stderr.write(`the web process answered HTTP ${response.status}\n`);
    process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(
    `the web process did not answer: ${error instanceof Error ? error.name : 'unknown'}\n`,
  );
  process.exitCode = 1;
}
