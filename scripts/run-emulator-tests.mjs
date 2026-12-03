import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const mode = process.argv[2];
const validModes = new Set(['rules', 'functions', 'functions-secrets']);

if (!mode || !validModes.has(mode)) {
  console.error(
    `Usage: node scripts/run-emulator-tests.mjs <${Array.from(validModes).join('|')}>`
  );
  process.exit(1);
}

const cwd = process.cwd();
const env = { ...process.env };

// Clear proxy overrides so local emulator traffic on 127.0.0.1 is never intercepted.
for (const proxyVar of [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
]) {
  delete env[proxyVar];
}
env.NO_PROXY = '127.0.0.1,localhost';
env.no_proxy = '127.0.0.1,localhost';
env.METADATA_SERVER_DETECTION = 'none';

// Use a guaranteed writable config directory for firebase-tools configstore.
const xdgConfigDir = path.join(os.tmpdir(), 'msgi-firebase-xdg');
fs.mkdirSync(xdgConfigDir, { recursive: true });
env.XDG_CONFIG_HOME = xdgConfigDir;

if (!env.VITEST_SKIP_INSTALL_CHECKS) {
  env.VITEST_SKIP_INSTALL_CHECKS = '1';
}

if (mode === 'functions' || mode === 'functions-secrets') {
  const tscEntrypoint = path.resolve(cwd, 'functions', 'node_modules', 'typescript', 'bin', 'tsc');
  const tsConfigPath = path.resolve(cwd, 'functions', 'tsconfig.json');
  const buildResult = spawnSync(process.execPath, [tscEntrypoint, '-p', tsConfigPath], {
    stdio: 'inherit',
    env,
  });
  if (buildResult.error) {
    console.error('[run-emulator-tests] Failed to compile Cloud Functions:', buildResult.error);
    process.exit(1);
  }
  if ((buildResult.status ?? 1) !== 0) {
    process.exit(buildResult.status ?? 1);
  }
}

let firebaseArgs;
if (mode === 'rules') {
  firebaseArgs = [
    'emulators:exec',
    '--only',
    'firestore,storage',
    'node scripts/run-vitest.mjs tests/rules',
  ];
} else if (mode === 'functions') {
  env.INITIAL_ADMIN_BOOTSTRAP_SECRET =
    env.INITIAL_ADMIN_BOOTSTRAP_SECRET || 'msgi-emulator-bootstrap-secret-2026';
  env.ROSTER_HASH_PEPPER =
    env.ROSTER_HASH_PEPPER || 'msgi-emulator-roster-pepper-2026-strong';
  env.MAP_CURSOR_HMAC_SECRET =
    env.MAP_CURSOR_HMAC_SECRET || 'msgi-emulator-cursor-hmac-secret-2026';
  firebaseArgs = [
    'emulators:exec',
    '--project',
    'demo-msgi-test',
    '--only',
    'auth,firestore,functions,storage',
    'node scripts/run-vitest.mjs tests/functions/cloudFunctions.emulator.test.ts --testTimeout=120000',
  ];
} else {
  const localSecretFile = path.resolve(cwd, 'functions', '.secret.local');
  if (fs.existsSync(localSecretFile)) {
    console.error(
      '[run-emulator-tests] functions/.secret.local exists; cannot run fail-closed missing-secrets test cleanly.'
    );
    process.exit(1);
  }
  delete env.INITIAL_ADMIN_BOOTSTRAP_SECRET;
  delete env.ROSTER_HASH_PEPPER;
  delete env.MAP_CURSOR_HMAC_SECRET;
  firebaseArgs = [
    'emulators:exec',
    '--project',
    'demo-msgi-secrets-test',
    '--only',
    'auth,firestore,functions',
    'node scripts/run-vitest.mjs tests/functions/secretsUnavailable.emulator.test.ts --testTimeout=120000',
  ];
}

const firebaseEntrypoint = path.resolve(cwd, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
const execResult = spawnSync(process.execPath, [firebaseEntrypoint, ...firebaseArgs], {
  stdio: 'inherit',
  env,
});

if (execResult.error) {
  console.error('[run-emulator-tests] Failed to run Firebase Emulator suite:', execResult.error);
  process.exit(1);
}

process.exit(execResult.status ?? 1);
