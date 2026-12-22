/*
 * Preloaded into the process under test (`node --import server-probe.mjs dist/main.js`) so the
 * benchmark can read its CPU time, peak RSS and event-loop lag over the IPC channel without any
 * benchmark code in the application.
 */
import { monitorEventLoopDelay } from 'node:perf_hooks';

const histogram = monitorEventLoopDelay({ resolution: 10 });
histogram.enable();

process.on('message', (message) => {
  if (message?.type !== 'sample') return;
  const usage = process.cpuUsage();
  process.send?.({
    type: 'sample',
    cpuMicros: usage.user + usage.system,
    maxRssBytes: process.resourceUsage().maxRSS * 1024,
    lagP99Ms: histogram.percentile(99) / 1e6,
    lagMaxMs: histogram.max / 1e6,
  });
  histogram.reset();
});
