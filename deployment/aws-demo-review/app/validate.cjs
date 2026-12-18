'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const revision = '090d56a40f4e1e1b1beb570cfab78d3ad75e611a';
const images = '/var/lib/sna-demo/vehicle-images';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function sourceArchive(file, built) {
  const archive = fs.readFileSync(file);
  const field = (offset, length) => archive.subarray(offset, offset + length).toString().split('\0')[0];
  const members = new Map();
  let offset = 0;
  let stamp = false;
  for (; offset + 512 <= archive.length; ) {
    if (archive.subarray(offset, offset + 512).every(byte => byte === 0)) break;
    const header = Buffer.from(archive.subarray(offset, offset + 512));
    const expected = field(offset + 148, 8).trim();
    header.fill(32, 148, 156);
    requireCondition(/^[0-7]+$/.test(expected) &&
      header.reduce((sum, byte) => sum + byte, 0) === parseInt(expected, 8), 'Invalid tar header checksum');
    const sizeText = field(offset + 124, 12).trim();
    requireCondition(/^[0-7]+$/.test(sizeText), 'Invalid tar member size');
    const size = parseInt(sizeText, 8);
    const type = field(offset + 156, 1);
    const name = [field(offset + 345, 155), field(offset, 100)].filter(Boolean).join('/').replace(/\/$/, '');
    const next = offset + 512 + 512 * Math.ceil(size / 512);
    requireCondition(next <= archive.length, 'Truncated archive');
    if (type === 'g') {
      const record = archive.subarray(offset + 512, offset + 512 + size).toString();
      requireCondition(offset === 0 && record === `52 comment=${revision}\n`, 'Unexpected archive revision or PAX metadata');
      stamp = true;
    } else {
      requireCondition(stamp && ['0', '', '5'].includes(type), 'Links, special files and extended metadata are prohibited');
      const parts = name.split('/');
      requireCondition(['backend', 'frontend'].includes(parts[0]) &&
        parts.every(part => /^[A-Za-z0-9_.@ -]+$/.test(part) && part !== '.' && part !== '..') &&
        !parts.some(part => /^(\.env($|\.)|\.git$|node_modules$|dist$|storage$)|\.(pem|key|pfx|sqlite3?|log|dump|bak)$/i.test(part)) &&
        !(parts.length === 1 && type !== '5'), 'Unauthorized archive member');
      requireCondition(!members.has(name), 'Duplicate archive member');
      const parent = parts.slice(0, -1).join('/');
      requireCondition(!parent || members.get(parent) === '5', 'Missing or invalid archive parent');
      members.set(name, type);
      if (built && type !== '5') {
        const output = path.join(built, name);
        requireCondition(fs.lstatSync(output).isFile() &&
          fs.realpathSync(output) === path.resolve(output) &&
          fs.readFileSync(output).equals(archive.subarray(offset + 512, offset + 512 + size)),
        'Build changed an approved source file');
      }
    }
    offset = next;
  }
  requireCondition(archive.length >= offset + 1024 &&
    archive.subarray(offset).every(byte => byte === 0), 'Invalid archive terminator');
  for (const required of ['backend/package-lock.json', 'backend/src/server.js', 'frontend/package-lock.json']) {
    requireCondition(members.has(required), 'Incomplete source archive');
  }
}

function manifest(root, promoted) {
  const records = [];
  const inventory = new Map();
  const walk = (relative) => {
    const file = path.join(root, relative);
    const info = fs.lstatSync(file);
    const mode = info.mode & 0o7777;
    requireCondition(!(mode & 0o7000), 'Special permission bits in release');
    if (promoted) requireCondition(info.uid === 0 && info.gid === 0 &&
      (info.isSymbolicLink() || !(mode & 0o022)), 'Unsafe promoted ownership or permissions');
    let kind;
    let attestation;
    if (info.isSymbolicLink()) {
      kind = 'link';
      const target = fs.readlinkSync(file);
      if (relative === 'backend/storage/vehicle-images') {
        requireCondition(target === images, 'Wrong persistent image target');
      } else {
        const location = path.posix.normalize(path.posix.join(path.posix.dirname(relative), target));
        requireCondition(/^backend\/node_modules\/(?:[^/]+\/)*\.bin\/[^/]+$/.test(relative) &&
          !path.posix.isAbsolute(target) && location.startsWith('backend/node_modules/'), 'Unauthorized release link');
        const resolved = fs.realpathSync(file);
        requireCondition(resolved.startsWith(path.resolve(root, 'backend/node_modules') + path.sep) &&
          fs.statSync(resolved).isFile(), 'Release link escapes dependency tree');
      }
      attestation = target;
    } else if (info.isDirectory()) {
      kind = 'dir';
    } else {
      requireCondition(info.isFile() && info.nlink === 1, 'Special file or hardlink in release');
      kind = 'file';
      attestation = hash(fs.readFileSync(file));
    }
    inventory.set(relative, kind);
    records.push([relative, kind, mode, info.uid, info.gid, attestation ?? null]);
    if (kind === 'dir') {
      for (const child of fs.readdirSync(file).sort()) {
        requireCondition(!/[\x00-\x1f\x7f\\]/.test(child), 'Unsafe release filename');
        walk(relative ? `${relative}/${child}` : child);
      }
    }
  };
  walk('');
  for (const [name, kind] of Object.entries({
    backend: 'dir', frontend: 'dir', 'backend/src/server.js': 'file',
    'backend/package-lock.json': 'file', 'backend/node_modules': 'dir',
    'frontend/package-lock.json': 'file', 'frontend/dist/index.html': 'file',
    'backend/storage/vehicle-images': 'link', '.source-sha256': 'file',
  })) requireCondition(inventory.get(name) === kind, `Missing or invalid release entry ${name}`);
  requireCondition(!inventory.has('frontend/node_modules') &&
    records.every(([name]) => !name || /^(backend(?:\/|$)|frontend(?:\/|$)|\.source-sha256$)/.test(name)),
  'Unexpected release top-level content');
  return JSON.stringify(records);
}

function compareEndpoints(before, current, stage, waiting = false) {
  const order = ['baseline', 'db', 'traccar', 'backend', 'proxy'];
  const endpoints = ['tcp 127.0.0.1:5432', 'tcp 127.0.0.1:8082',
    'tcp 127.0.0.1:5055', 'tcp 127.0.0.1:3000', 'tcp 127.0.0.1:8090'];
  const active = { baseline: 0, db: 1, traccar: 3, backend: 4, proxy: 5 };
  requireCondition(order.includes(stage), 'Invalid listener stage');
  const baseline = new Set(before.trim().split('\n').filter(Boolean));
  const now = new Set(current.trim().split('\n').filter(Boolean));
  const reserved = /:(5432|8082|5055|3000|8090)$/;
  requireCondition([...baseline].every(line => !reserved.test(line)), 'Baseline already contains a reserved demo port');
  const desired = new Set([...baseline, ...endpoints.slice(0, active[stage])]);
  const extra = [...now].filter(line => !desired.has(line));
  const missing = [...desired].filter(line => !now.has(line));
  console.log(JSON.stringify({ stage, extra, missing }));
  if (waiting && !extra.length && missing.length && missing.every(line => !baseline.has(line))) return false;
  requireCondition(!extra.length && !missing.length, 'Listener inventory differs from approved stage');
  return true;
}

function verifyIdentity(document, instance, account, region) {
  requireCondition(document.instanceId === instance && document.accountId === account &&
    document.region === region && document.instanceType === 'm7i-flex.large' &&
    document.architecture === 'x86_64', 'Instance identity differs from approval');
}

function verifyLedger(expected, actual, mode) {
  const rows = content => content.split(/\r?\n/).filter(Boolean);
  const wanted = rows(expected);
  const found = rows(actual);
  requireCondition(wanted.length === 17 && new Set(wanted).size === 17 &&
    found.every((entry, index) => entry === wanted[index]) &&
    (mode === 'prefix' || (mode === 'exact' && found.length === 17)),
  'Migration ledger differs from the approved ordered checksums');
}

module.exports = { sourceArchive, manifest, compareEndpoints, verifyIdentity, verifyLedger };
function validateConfig(kind, template, rendered) {
  const active = file => fs.readFileSync(file, 'utf8').split(/\r?\n/)
    .filter(line => line && !line.startsWith('#')).join('\n');
  const before = active(template).split('REPLACE_PRIVATELY');
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const value = kind === 'traccar' ? '[A-Za-z0-9_-]{32,128}' : '[A-Za-z0-9@._+-]{3,254}';
  const actual = active(rendered);
  requireCondition(!actual.includes('REPLACE_PRIVATELY') &&
    new RegExp('^' + before.map(escape).join(value) + '$').test(actual), 'Installed private configuration differs from approved template');
  if (kind === 'backend') {
    for (const key of ['DB_PASSWORD', 'JWT_SECRET', 'TRACCAR_PASSWORD', 'ALERT_FORWARD_TOKEN']) {
      requireCondition(new RegExp(`^${key}=[A-Za-z0-9_-]{32,128}$`, 'm').test(actual), 'Missing or invalid generated secret');
    }
  } else {
    const tokens = [...actual.matchAll(/Authorization: Bearer ([A-Za-z0-9_-]+)/g)].map(match => match[1]);
    requireCondition(tokens.length === 2 && tokens[0] === tokens[1], 'Traccar forwarding tokens differ');
  }
}
if (require.main === module) {
  const [action, a, b, c, d] = process.argv.slice(2);
  try {
    if (action === 'archive') sourceArchive(a, b);
    else if (action === 'manifest') console.log(manifest(a, true));
    else if (action === 'tree') manifest(a, false);
    else if (action === 'listeners') {
      if (!compareEndpoints(fs.readFileSync(a, 'utf8'), fs.readFileSync(b, 'utf8'), c, d === 'wait')) process.exitCode = 3;
    }
    else if (action === 'backend' || action === 'traccar') validateConfig(action, a, b);
    else if (action === 'identity') verifyIdentity(JSON.parse(fs.readFileSync(0, 'utf8')), a, b, c);
    else if (action === 'ledger') verifyLedger(fs.readFileSync(a, 'utf8'), fs.readFileSync(b, 'utf8'), c);
    else throw new Error('Unknown validation action');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
