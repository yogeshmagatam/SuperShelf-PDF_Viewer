/**
 * Runs every test suite against a fresh, throwaway data directory so tests
 * are deterministic and never read or modify the live server/data/db.json.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const suites = ['test_supershelf.js', 'test_security_solid.js', 'test_lms_integration.js'];

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supershelf-test-'));
let failed = false;

try {
  for (const suite of suites) {
    console.log(`\n▶ ${suite}`);
    const result = spawnSync(process.execPath, [path.join(root, suite)], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, SUPERSHELF_DATA_DIR: dataDir, NODE_ENV: 'test' }
    });
    if (result.status !== 0) failed = true;
  }
} finally {
  fs.rmSync(dataDir, { recursive: true, force: true });
}

process.exit(failed ? 1 : 0);
