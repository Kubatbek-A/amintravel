import { loadConfigOrExit } from './config/config.js';
import { parseProbeArgs, probeSupplier, probeToday } from './suppliers/supplier-probe.js';

// Checks one supplier's live API with read requests only and prints the report as JSON:
// `node dist/supplier-probe.js --supplier <N> [--departure <id>] [--country <id>] [--from <date>]
// [--details <1-5>] [--contents <1-5>]` (`--details`: the description of the first hotels found,
// stage 5, part 6; `--contents`: the package, the flights and the paid extras of the first offers
// found, stage 9, part 5).
// Exit code 0 when no step failed, 1 when one did or the supplier is not configured, 2 on bad
// arguments. The report never holds the token or the supplier's address.
const parsed = parseProbeArgs(process.argv.slice(2), probeToday());
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}
const { supplier, ...args } = parsed.args;
const credentials = loadConfigOrExit().suppliers.get(supplier);
if (credentials === undefined) {
  process.stderr.write(
    `supplier ${supplier} is not configured: SUPPLIER_${supplier}_BASE_URL and SUPPLIER_${supplier}_API_TOKEN are not set\n`,
  );
  process.exit(1);
}
const report = await probeSupplier(`supplier${supplier}`, credentials, args);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = report.ok ? 0 : 1;
