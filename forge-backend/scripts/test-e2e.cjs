const { spawnSync } = require('node:child_process');

let database;
try {
  database = new URL(process.env.DATABASE_URL || '');
} catch {
  console.error('Set DATABASE_URL to an isolated local PostgreSQL forge_test database.');
  process.exit(1);
}

const localHosts = ['localhost', '127.0.0.1', '[::1]'];
if (!['postgres:', 'postgresql:'].includes(database.protocol) ||
    !localHosts.includes(database.hostname) || database.pathname !== '/forge_test' ||
    [...database.searchParams.keys()].some((key) => key !== 'schema')) {
  console.error('E2E requires a loopback PostgreSQL database named exactly forge_test.');
  process.exit(1);
}

const result = spawnSync(process.execPath, [
  require.resolve('jest/bin/jest'),
  '--config', './test/jest-e2e.json',
  '--runInBand',
  ...process.argv.slice(2),
], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: 'forge-disposable-e2e-jwt-secret',
    ENABLE_OPENWA_LIVE: 'false',
    ENABLE_INSTAGRAM_LIVE: 'false',
  },
});

process.exitCode = result.status ?? 1;
