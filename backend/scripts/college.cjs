// Start a local SQLite instance without touching dev.db.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

process.chdir(path.resolve(__dirname, '..'));
require('dotenv/config');
if (process.env.NODE_ENV === 'production') throw new Error('Local use only');
const demo = process.argv.includes('--demo');
if (demo && process.env.OTP_MODE === 'live') throw new Error('Disable live OTP before running a local demo.');
const db = demo
  ? path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'partshift-demo-')), 'demo.db')
  : path.resolve('prisma/college.db');
const client = path.resolve('node_modules/.prisma/client/schema.prisma');
if (!fs.existsSync(client) || !fs.readFileSync(client, 'utf8').includes('provider = "sqlite"')) {
  throw new Error('Run npm run prisma:generate before starting the local app.');
}
if (!fs.existsSync(db)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'partshift-empty-'));
  const copy = path.join(dir, 'schema.prisma');
  const empty = path.join(dir, 'dev.db');
  fs.copyFileSync('prisma/schema.prisma', copy);
  execFileSync(process.execPath, [require.resolve('prisma'), 'db', 'push', '--schema', copy, '--skip-generate'], { stdio: 'inherit' });
  fs.copyFileSync(empty, db, fs.constants.COPYFILE_EXCL);
  fs.unlinkSync(empty);
  fs.unlinkSync(copy);
  fs.rmdirSync(dir);
}
Object.assign(process.env, {
  NODE_ENV: 'development', TESTING: 'false', PARTSHIFT_COLLEGE_DB: 'file:' + db.split(path.sep).join('/'),
});
require('ts-node/register');
async function start() {
  if (demo) {
    const secret = () => require('node:crypto').randomBytes(32).toString('hex');
    Object.assign(process.env, {
      PARTSHIFT_DEMO: 'local', OTP_MODE: 'sandbox', NOTIFY_LIVE: 'false',
      JWT_SECRET: secret(), JWT_REFRESH_SECRET: secret(), OTP_HASH_SECRET: secret(),
      MODERATION_FALLBACK_MODE: 'local_regex', RAZORPAY_MODE: 'sandbox',
      RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: '',
      REDIS_URL: '', AI_SERVICE_URL: 'http://127.0.0.1:1', STORAGE_PROVIDER: 'local_disk',
    });
    const { PrismaClient } = require('@prisma/client');
    const client = new PrismaClient({ datasourceUrl: process.env.PARTSHIFT_COLLEGE_DB });
    try {
      await require('./demo-fixtures.cjs')(client);
    } finally {
      await client.$disconnect();
    }
  }
  require('../src/main.ts');
}
start().catch(err => { console.error(err.message); process.exit(1); });
