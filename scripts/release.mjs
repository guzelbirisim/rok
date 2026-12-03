// Copies the current working tree to a separate folder, installs and builds it there, so a live
// instance can keep serving testers while development continues here.
//
//   node scripts/release.mjs C:\dev\chessdc-live
//
// Copies every file git would track (untracked included, .gitignore respected), removes files that
// no longer exist, and leaves the target's .env and data/ alone. Reinstalls dependencies only when
// package-lock.json changed (stop the live server first then: Windows locks its binaries), then
// builds the website. Restart the live server afterwards; it runs the database migrations on start.

import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const target = process.argv[2];
if (!target) {
  console.error('Usage: node scripts/release.mjs <target-dir>');
  process.exit(1);
}
const source = path.resolve(import.meta.dirname, '..');
const dest = path.resolve(target);
if (dest === source) throw new Error('The target must be a different folder');

// A command string (not file + args): npm is a .cmd shim on Windows, which needs a shell.
const run = (command, cwd) => execSync(command, { cwd, stdio: 'inherit' });
const list = (cwd) =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);

const files = list(source).filter((file) => fs.existsSync(path.join(source, file)));
const keep = new Set(files);

// Remove files deleted since the last release. The target has no git repo, so walk it, skipping
// what the release never owns: installs, builds, the database, secrets and the copied engine.
const NOT_OURS = /(^|\/)(node_modules|dist|data)(\/|$)|^\.env$|^apps\/web\/public\/engine\/./;
function prune(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(dest, full).replaceAll('\\', '/');
    if (NOT_OURS.test(rel)) continue;
    if (entry.isDirectory()) prune(full);
    else if (!keep.has(rel)) fs.rmSync(full);
  }
}
if (fs.existsSync(dest)) prune(dest);

for (const file of files) {
  const to = path.join(dest, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(source, file), to);
}
console.log(`Copied ${files.length} files to ${dest}`);

// Reinstall only when the lockfile changed: `npm ci` wipes node_modules, which a running server holds.
const lockHash = createHash('sha256')
  .update(fs.readFileSync(path.join(dest, 'package-lock.json')))
  .digest('hex');
const stamp = path.join(dest, 'node_modules', '.release-lock-hash');
if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== lockHash) {
  console.log('Dependencies changed: reinstalling (the live server must be stopped).');
  // --ignore-scripts: native modules here ship prebuilt binaries, and install scripts would need Python.
  run('npm ci --ignore-scripts --no-audit --no-fund', dest);
  fs.writeFileSync(stamp, lockHash);
}
run('npm run build', dest);
console.log('Release ready. Restart the live server to apply it.');
