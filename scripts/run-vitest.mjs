import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

// Fail loudly if jsdom is missing locally before skipping Vitest's parent-dir install probe
// (the parent-dir walk can trigger EPERM in restricted sandboxes on Windows).
try {
  require.resolve('jsdom');
} catch {
  console.error('[run-vitest] Required test dependency "jsdom" could not be resolved.');
  process.exit(1);
}

const vitestEntrypoint = path.resolve(process.cwd(), 'node_modules', 'vitest', 'vitest.mjs');
const args = process.argv.slice(2);

const env = { ...process.env };
if (!env.VITEST_SKIP_INSTALL_CHECKS) {
  env.VITEST_SKIP_INSTALL_CHECKS = '1';
}

const result = spawnSync(process.execPath, [vitestEntrypoint, 'run', ...args], {
  stdio: 'inherit',
  env,
});

if (result.error) {
  console.error('[run-vitest] Failed to launch Vitest:', result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
