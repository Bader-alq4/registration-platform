// Runs migrations and the seed script against the test database before
// `npm test` starts Jest, so every run starts from the same known fixtures
// (seed.js truncates its tables first, so this is safe to re-run).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.test') });
const { execSync } = require('child_process');

const run = (cmd) => execSync(cmd, { stdio: 'inherit', env: process.env, cwd: require('path').join(__dirname, '..') });

run('npx node-pg-migrate up');
run('node scripts/seed.js');
