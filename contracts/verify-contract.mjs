#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const HTTP_METHODS = new Set(['GET', 'POST', 'PATCH', 'PUT', 'DELETE']);
const REQUIRED_SECURITY_SCHEMES = ['BearerAuth', 'CookieAuth'];
const REQUIRED_ERROR_CODES = ['400', '401', '403', '404', '409', '429', '503'];

function walkFiles(dir, exts, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist' || entry.name === 'build') {
        continue;
      }
      walkFiles(full, exts, results);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function normalizePath(rawPath) {
  let p = rawPath.trim();
  p = p.replace(/^https?:\/\/[^/]+/i, '');
  p = p.split('?')[0].split('#')[0];
  p = p.replace(/^\/?api\/v1(?=\/|$)/i, '');
  if (!p.startsWith('/')) p = `/${p}`;
  // Normalize Express :param, Retrofit {param}, Swift \(var), JS ${var} -> {param}
  p = p.replace(/\$\{[^}]+\}/g, '{param}');
  p = p.replace(/\\\([^)]+\)/g, '{param}');
  p = p.replace(/\{[^}]+\}/g, '{param}');
  p = p.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '{param}');
  p = p.replace(/\/+/g, '/');
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}

function parseOpenApiSpec(yamlText) {
  const lines = yamlText.split(/\r?\n/);
  let version = null;
  let section = null;
  let componentSubSection = null;
  let currentPath = null;
  let currentMethod = null;

  const paths = new Map(); // rawPath -> { canonical, methods: Set<string>, responseCodes: Set<string> }
  const securitySchemes = new Set();
  const schemas = new Set();
  const documentedResponseCodes = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const indent = line.match(/^ */)[0].length;
    const trimmed = line.trim();

    if (indent === 0) {
      const topMatch = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (topMatch) {
        section = topMatch[1];
        componentSubSection = null;
        currentPath = null;
        currentMethod = null;
        if (section === 'openapi') {
          version = topMatch[2].replace(/^['"]|['"]$/g, '').trim();
        }
      }
      continue;
    }

    if (section === 'components') {
      if (indent === 2) {
        const subMatch = trimmed.match(/^([A-Za-z0-9_-]+):\s*$/);
        componentSubSection = subMatch ? subMatch[1] : null;
      } else if (indent === 4) {
        const itemMatch = trimmed.match(/^([A-Za-z0-9_-]+):\s*/);
        if (itemMatch) {
          if (componentSubSection === 'securitySchemes') securitySchemes.add(itemMatch[1]);
          if (componentSubSection === 'schemas') schemas.add(itemMatch[1]);
        }
      }
      continue;
    }

    if (section === 'paths') {
      if (indent === 2) {
        const pathMatch = trimmed.match(/^(['"]?)(\/[^:'"]*)\1:\s*$/);
        if (pathMatch) {
          currentPath = pathMatch[2];
          currentMethod = null;
          if (!paths.has(currentPath)) {
            paths.set(currentPath, {
              rawPath: currentPath,
              canonical: normalizePath(currentPath),
              methods: new Set(),
              responseCodes: new Set(),
            });
          }
        }
      } else if (indent === 4 && currentPath) {
        const methodMatch = trimmed.match(/^(get|post|put|patch|delete|options|head):\s*$/i);
        if (methodMatch) {
          currentMethod = methodMatch[1].toUpperCase();
          paths.get(currentPath).methods.add(currentMethod);
        }
      } else if (indent === 8 && currentPath && currentMethod) {
        const respMatch = trimmed.match(/^['"]?(\d{3})['"]?:\s*/);
        if (respMatch) {
          const code = respMatch[1];
          paths.get(currentPath).responseCodes.add(code);
          documentedResponseCodes.add(code);
        }
      }
    }
  }

  return { version, paths, securitySchemes, schemas, documentedResponseCodes };
}

function scanBackendControllers() {
  const backendSrc = path.join(ROOT, 'backend', 'src');
  const files = walkFiles(backendSrc, ['.ts']).filter(
    (f) => !f.endsWith('.spec.ts') && !f.endsWith('.test.ts'),
  );

  const routes = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (!content.includes('@Controller(')) continue;

    // Split around @Controller(...) declarations in case a file defines multiple controllers
    const controllerRegex = /@Controller\(([^)]*)\)/g;
    const matches = [...content.matchAll(controllerRegex)];

    for (let idx = 0; idx < matches.length; idx++) {
      const m = matches[idx];
      const startPos = m.index;
      const endPos = idx + 1 < matches.length ? matches[idx + 1].index : content.length;
      const slice = content.slice(startPos, endPos);

      const rawPrefix = m[1].trim().replace(/^['"`]|['"`]$/g, '');
      const routeDecRegex = /@(Get|Post|Patch|Put|Delete)\(([^)]*)\)/g;

      let rm;
      while ((rm = routeDecRegex.exec(slice)) !== null) {
        const method = rm[1].toUpperCase();
        const rawSub = rm[2].trim().replace(/^['"`]|['"`]$/g, '');
        const joined = [rawPrefix, rawSub].filter(Boolean).join('/');
        const canonical = normalizePath(`/${joined}`);
        const lineOffset = content.slice(0, startPos + rm.index).split(/\r?\n/).length;

        routes.push({
          method,
          canonical,
          raw: `/${joined}`,
          file: path.relative(ROOT, file),
          line: lineOffset,
        });
      }
    }
  }

  return routes;
}

function expandKnownTemplateLiterals(rawExpr, contextWindow) {
  // Handle `/attendance/${type}` where enclosing function declares `type: 'check-in' | 'check-out'`
  const varMatches = [...rawExpr.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g)];
  if (varMatches.length === 1) {
    const varName = varMatches[0][1];
    const unionRe = new RegExp(`${varName}\\s*:\\s*(['"][^'"]+['"](?:\\s*\\|\\s*['"][^'"]+['"])+)`);
    const unionMatch = contextWindow.match(unionRe);
    if (unionMatch) {
      const variants = [...unionMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((v) => v[1]);
      if (variants.length > 0) {
        return variants.map((variant) => rawExpr.replace(`\${${varName}}`, variant));
      }
    }
  }
  return [rawExpr];
}

function extractBalancedCallArgs(content, openParenIdx) {
  let depth = 0;
  let inQuote = null;
  let escaped = false;
  for (let i = openParenIdx; i < content.length; i++) {
    const ch = content[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuote) {
      escaped = true;
      continue;
    }
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      inQuote = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) {
        return content.slice(openParenIdx + 1, i);
      }
    }
  }
  return '';
}

function scanWebClientCalls() {
  const webSrc = path.join(ROOT, 'web', 'src');
  const files = walkFiles(webSrc, ['.ts', '.tsx']);
  const calls = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');

    // Match apiFetch<...>(...) using balanced parentheses for options parsing
    const apiFetchStartRe = /\bapiFetch\s*(?:<[\s\S]*?>)?\s*\(/g;
    let m;
    while ((m = apiFetchStartRe.exec(content)) !== null) {
      const openParenIdx = m.index + m[0].length - 1;
      const argsStr = extractBalancedCallArgs(content, openParenIdx);
      const firstArgMatch = argsStr.match(/^\s*(['"`])([^'"`]+)\1/);
      if (!firstArgMatch) continue;

      const rawPath = firstArgMatch[2];
      if (!rawPath.startsWith('/')) continue;

      const restArgs = argsStr.slice(firstArgMatch[0].length);
      const methodMatch = restArgs.match(/\bmethod\s*:\s*['"]([A-Za-z]+)['"]/i);
      const method = (methodMatch ? methodMatch[1] : 'GET').toUpperCase();
      const line = content.slice(0, m.index).split(/\r?\n/).length;
      const contextWindow = content.slice(Math.max(0, m.index - 500), m.index + 100);

      for (const expanded of expandKnownTemplateLiterals(rawPath, contextWindow)) {
        calls.push({
          client: 'web',
          method,
          canonical: normalizePath(expanded),
          raw: expanded,
          file: path.relative(ROOT, file),
          line,
        });
      }
    }

    // Match direct fetch(`${getApiUrl()}/auth/refresh`, { method: 'POST', ... }) in web/src/lib/api.ts
    const directFetchRe = /\bfetch\(\s*`\$\{getApiUrl\(\)\}([^`]+)`\s*,\s*/g;
    while ((m = directFetchRe.exec(content)) !== null) {
      const rawPath = m[1];
      if (rawPath === '${path}') continue;
      const openParenIdx = m.index + m[0].indexOf('(');
      const argsStr = extractBalancedCallArgs(content, openParenIdx);
      const methodMatch = argsStr.match(/\bmethod\s*:\s*['"]([A-Za-z]+)['"]/i);
      const method = (methodMatch ? methodMatch[1] : 'GET').toUpperCase();
      const line = content.slice(0, m.index).split(/\r?\n/).length;
      calls.push({
        client: 'web',
        method,
        canonical: normalizePath(rawPath),
        raw: rawPath,
        file: path.relative(ROOT, file),
        line,
      });
    }
  }

  return calls;
}

function scanAndroidClientCalls() {
  const androidSrc = path.join(ROOT, 'android', 'app', 'src');
  const files = walkFiles(androidSrc, ['.kt']);
  const calls = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const re = /@(GET|POST|PATCH|PUT|DELETE)\(\s*"([^"]+)"\s*\)/g;
    let m;
    while ((m = re.exec(content)) !== null) {
      const method = m[1].toUpperCase();
      const rawPath = m[2];
      const line = content.slice(0, m.index).split(/\r?\n/).length;
      calls.push({
        client: 'android',
        method,
        canonical: normalizePath(rawPath),
        raw: rawPath,
        file: path.relative(ROOT, file),
        line,
      });
    }
  }

  return calls;
}

function scanIosClientCalls() {
  const iosSrc = path.join(ROOT, 'ios', 'PartShiftApp');
  const files = walkFiles(iosSrc, ['.swift']);
  const calls = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    // Match request(path: "...", method: "..."?) across single or multiple lines
    const re = /\brequest\(\s*path:\s*"([^"]+)"(?:\s*,\s*method:\s*"([A-Za-z]+)")?/g;
    let m;
    while ((m = re.exec(content)) !== null) {
      const rawPath = m[1];
      const method = (m[2] || 'GET').toUpperCase();
      const line = content.slice(0, m.index).split(/\r?\n/).length;
      calls.push({
        client: 'ios',
        method,
        canonical: normalizePath(rawPath),
        raw: rawPath,
        file: path.relative(ROOT, file),
        line,
      });
    }
  }

  return calls;
}

function checkForbiddenStalePaths() {
  const targets = [
    path.join(ROOT, 'contracts', 'openapi.yaml'),
    ...walkFiles(path.join(ROOT, 'web', 'src'), ['.ts', '.tsx']),
    ...walkFiles(path.join(ROOT, 'android', 'app', 'src'), ['.kt']),
    ...walkFiles(path.join(ROOT, 'ios', 'PartShiftApp'), ['.swift']),
  ];

  const stalePatterns = [
    {
      label: '/shifts/{id}/attendance-token',
      regex: /shifts\/(?:\{[^}]+\}|:[A-Za-z_]+|\$\{[^}]+\}|\\\([^)]+\))\/attendance-token/g,
    },
    {
      label: '/applications/{appId}/review (without /payments prefix)',
      regex: /(?<!payments)\/applications\/(?:\{[^}]+\}|:[A-Za-z_]+|\$\{[^}]+\}|\\\([^)]+\))\/review/g,
    },
    {
      label: 'root /disputes (without /admin prefix)',
      regex: /(?:(?<!\/admin)(['"`])\/disputes\1|@(?:GET|POST|PATCH|PUT|DELETE)\(\s*"disputes"\s*\)|^\s*\/disputes:\s*$)/g,
    },
  ];

  const violations = [];
  for (const file of targets) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((lineText, idx) => {
      for (const pat of stalePatterns) {
        if (pat.regex.test(lineText)) {
          violations.push({
            pattern: pat.label,
            file: path.relative(ROOT, file),
            line: idx + 1,
            snippet: lineText.trim(),
          });
        }
        pat.regex.lastIndex = 0;
      }
    });
  }

  return violations;
}

function main() {
  const openApiPath = path.join(ROOT, 'contracts', 'openapi.yaml');
  if (!fs.existsSync(openApiPath)) {
    console.error(`ERROR: Missing ${openApiPath}`);
    process.exit(1);
  }

  const openApiText = fs.readFileSync(openApiPath, 'utf8');
  const spec = parseOpenApiSpec(openApiText);

  const errors = [];

  if (spec.version !== '3.1.0') {
    errors.push(`OpenAPI version must be 3.1.0 (found: ${spec.version ?? 'missing'})`);
  }

  for (const scheme of REQUIRED_SECURITY_SCHEMES) {
    if (!spec.securitySchemes.has(scheme)) {
      errors.push(`Missing required securityScheme in contracts/openapi.yaml: ${scheme}`);
    }
  }

  if (!spec.schemas.has('ErrorResponse')) {
    errors.push('Missing required ErrorResponse schema in contracts/openapi.yaml');
  }

  for (const code of REQUIRED_ERROR_CODES) {
    if (!spec.documentedResponseCodes.has(code)) {
      errors.push(`HTTP error code ${code} is not documented on any endpoint in contracts/openapi.yaml`);
    }
  }

  // Build OpenAPI (METHOD + canonicalPath) index
  const openApiOps = new Map();
  for (const entry of spec.paths.values()) {
    for (const method of entry.methods) {
      if (!HTTP_METHODS.has(method)) continue;
      const key = `${method} ${entry.canonical}`;
      openApiOps.set(key, entry);
    }
  }

  // 1. Backend routes -> OpenAPI parity
  const backendRoutes = scanBackendControllers();
  const backendOps = new Map();
  for (const route of backendRoutes) {
    const key = `${route.method} ${route.canonical}`;
    backendOps.set(key, route);
    if (!openApiOps.has(key)) {
      errors.push(
        `Undocumented backend route: ${route.method} ${route.canonical} (raw: ${route.raw}) at ${route.file}:${route.line}`,
      );
    }
  }

  // 2. OpenAPI routes -> Backend parity (catch stale OpenAPI operations)
  for (const [key, entry] of openApiOps.entries()) {
    if (!backendOps.has(key)) {
      errors.push(
        `Stale OpenAPI operation not found in backend controllers: ${key} (defined as ${entry.rawPath})`,
      );
    }
  }

  // 3. Client API calls -> OpenAPI parity
  const webCalls = scanWebClientCalls();
  const androidCalls = scanAndroidClientCalls();
  const iosCalls = scanIosClientCalls();
  const allClientCalls = [...webCalls, ...androidCalls, ...iosCalls];

  for (const call of allClientCalls) {
    const key = `${call.method} ${call.canonical}`;
    if (!openApiOps.has(key)) {
      errors.push(
        `Client/OpenAPI mismatch [${call.client}]: ${call.method} ${call.canonical} (raw: "${call.raw}") at ${call.file}:${call.line}`,
      );
    }
  }

  // 4. Stale pre-existing broken path check
  const staleViolations = checkForbiddenStalePaths();
  for (const v of staleViolations) {
    errors.push(
      `Forbidden legacy broken path (${v.pattern}) found at ${v.file}:${v.line}: ${v.snippet}`,
    );
  }

  console.log('=== PartShift API Contract Verification ===');
  console.log(`OpenAPI version       : ${spec.version}`);
  console.log(`Security schemes      : ${[...spec.securitySchemes].join(', ')}`);
  console.log(`Error codes covered   : ${[...spec.documentedResponseCodes].filter((c) => Number(c) >= 400).sort().join(', ')}`);
  console.log(`OpenAPI operations    : ${openApiOps.size}`);
  console.log(`Backend routes        : ${backendOps.size}`);
  console.log(`Web client calls      : ${webCalls.length}`);
  console.log(`Android client calls  : ${androidCalls.length}`);
  console.log(`iOS client calls      : ${iosCalls.length}`);
  console.log(`Stale path violations : ${staleViolations.length}`);

  if (errors.length > 0) {
    console.error(`\nFAILED with ${errors.length} contract error(s):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('\nPASSED: 100% route parity across backend, OpenAPI 3.1.0, Web, Android, and iOS.');
}

main();
