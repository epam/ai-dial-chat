/*
 * Command line for the chat-api HTTP benchmark (`npm run bench:chat-api -- <command>`). Kept apart
 * from `chat-api-http.mjs` so the decision logic never imports the process-driving runner.
 */
import { BENCH_CONFIG, DECISION, configFingerprint, decide } from './chat-api-http.mjs';

const USAGE = `Usage: npm run bench:chat-api -- <command>

  config            Print the frozen configuration and its fingerprint.
  run --dist <dir> --variant <name> --out <file> [--skip-ramp]
                    Run every workload against one built chat-api (dist/main.js).
  pairs --baseline <dir> --candidate <dir> --count <n> --out <file> [--skip-ramp]
                    Alternate baseline and candidate runs n times, then print the decision.
  decide <file>     Judge a stored results file ({ fingerprint-tagged pairs }) and print the decision.
                    Exits 0 on pass, 1 on fail, 2 on inconclusive.
`;

const parseFlags = (args) => {
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    if (!args[index].startsWith('--')) continue;
    const key = args[index].slice(2);
    const next = args[index + 1];
    if (next === undefined || next.startsWith('--')) flags[key] = true;
    else {
      flags[key] = next;
      index += 1;
    }
  }
  return flags;
};

async function main(argv) {
  const [command, file] = argv;
  if (command === 'config') {
    process.stdout.write(`${JSON.stringify({ fingerprint: configFingerprint(), config: BENCH_CONFIG }, null, 2)}\n`);
    return 0;
  }
  if (command === 'run' || command === 'pairs') {
    const flags = parseFlags(argv.slice(1));
    const { writeFile, mkdir } = await import('node:fs/promises');
    const { dirname } = await import('node:path');
    const { runVariant } = await import('./chat-api-http-runner.mjs');
    const log = (line) => process.stderr.write(`[bench] ${line}\n`);
    const save = async (path, value) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
    };
    const skipRamp = flags['skip-ramp'] === true;
    if (command === 'run') {
      await save(flags.out, await runVariant({ dist: flags.dist, variant: flags.variant ?? 'candidate', skipRamp, log }));
      return 0;
    }
    const pairs = [];
    for (let index = 0; index < Number(flags.count ?? BENCH_CONFIG.minPairs); index += 1) {
      /* Alternate which adapter goes first, so warm file caches and thermals favour neither. */
      const order = index % 2 === 0 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
      const runs = {};
      for (const side of order) {
        log(`pair ${index + 1}: ${side}`);
        runs[side] = await runVariant({ dist: flags[side], variant: side, skipRamp, log });
      }
      pairs.push({ fingerprint: configFingerprint(), ...runs });
      await save(flags.out, { pairs });
    }
    const result = decide(pairs);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return { [DECISION.Pass]: 0, [DECISION.Fail]: 1, [DECISION.Inconclusive]: 2 }[result.decision];
  }
  if (command === 'decide' && file) {
    const { readFile } = await import('node:fs/promises');
    const stored = JSON.parse(await readFile(file, 'utf8'));
    const result = decide(stored.pairs ?? stored);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return { [DECISION.Pass]: 0, [DECISION.Fail]: 1, [DECISION.Inconclusive]: 2 }[result.decision];
  }
  process.stderr.write(USAGE);
  return 2;
}

if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replaceAll('\\', '/').replace(/^\//, '')}`).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exitCode = 3;
  }
}
