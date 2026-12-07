import * as fs from 'fs';
import * as path from 'path';

const CANDIDATE_CONFIG_PATHS = [
  path.resolve(process.cwd(), 'config', 'partshift.config.json'),
  path.resolve(process.cwd(), '..', 'config', 'partshift.config.json'),
];

export function readConfigFileTestingFlag(): boolean {
  for (const candidate of CANDIDATE_CONFIG_PATHS) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw) as { testing?: unknown };
        if (typeof parsed.testing === 'boolean') {
          return parsed.testing;
        }
      }
    } catch {
      // Ignore unreadable or malformed optional config file and fall back cleanly
    }
  }
  return false;
}

/**
 * Central Test Area switch (`testing = true | false`).
 * - Always forced to `false` in `NODE_ENV === 'production'` or `OTP_MODE === 'live'`.
 * - Otherwise `process.env.TESTING` ('true'|'false') overrides `config/partshift.config.json`.
 */
export function isTestingEnabled(): boolean {
  if (process.env.NODE_ENV === 'production' || process.env.OTP_MODE === 'live') {
    return false;
  }
  const envTesting = process.env.TESTING?.trim().toLowerCase();
  if (envTesting === 'true') return true;
  if (envTesting === 'false') return false;
  return readConfigFileTestingFlag();
}
