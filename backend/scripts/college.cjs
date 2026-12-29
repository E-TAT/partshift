// Start a local SQLite instance without touching dev.db.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

process.chdir(path.resolve(__dirname, '..'));
require('dotenv/config');
if (process.env.NODE_ENV === 'production') throw new Error('Local use only');
const db = path.resolve('prisma/college.db');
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
require('../src/main.ts');
