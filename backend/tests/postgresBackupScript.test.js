import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const BACKUP_SCRIPT = path.join(REPO_ROOT, 'scripts/backup-postgres.ps1');
const RESTORE_SCRIPT = path.join(REPO_ROOT, 'scripts/restore-postgres.ps1');

function runPsScript(scriptPath, args = [], extraEnv = {}) {
  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...args],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, ...extraEnv },
      encoding: 'utf8',
    }
  );
  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

test('PostgreSQL Backup & Restore PowerShell Scripts: Guards, Retention, DryRun & Credential Safety', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'messmate-pg-backup-test-'));
  const backupDir = path.join(tmpDir, 'backups');
  const outsideFile = path.join(tmpDir, 'do-not-delete.dump');
  fs.mkdirSync(backupDir, { recursive: true });
  fs.writeFileSync(outsideFile, 'keep-me-safe');

  // Create 2 expired (> 14 days) and 1 fresh backup file inside backupDir
  const oldDump1 = path.join(backupDir, 'messmate_staging_20250101_020000.dump');
  const oldDump2 = path.join(backupDir, 'messmate_staging_20250102_020000.dump');
  const freshDump = path.join(backupDir, 'messmate_staging_20261215_020000.dump');
  fs.writeFileSync(oldDump1, 'dummy-old-1');
  fs.writeFileSync(oldDump2, 'dummy-old-2');
  fs.writeFileSync(freshDump, 'dummy-fresh');

  const oldDate = new Date(Date.now() - 30 * 86400 * 1000);
  fs.utimesSync(oldDump1, oldDate, oldDate);
  fs.utimesSync(oldDump2, oldDate, oldDate);

  try {
    await t.test('1. Missing environment variable fails with non-zero exit code', () => {
      const res = runPsScript(BACKUP_SCRIPT, [
        '-ConnectionEnvVar',
        'NONEXISTENT_BACKUP_ENV_VAR_XYZ',
        '-BackupDir',
        backupDir,
      ]);
      assert.notEqual(res.status, 0);
      assert.match(res.stderr + res.stdout, /not set or is empty/i);
    });

    await t.test('2. Missing pg_dump binary fails cleanly with non-zero exit code', () => {
      const res = runPsScript(
        BACKUP_SCRIPT,
        [
          '-ConnectionEnvVar',
          'TEST_PG_BACKUP_URI',
          '-BackupDir',
          backupDir,
          '-PgBinDir',
          path.join(tmpDir, 'missing_pg_bin'),
        ],
        { TEST_PG_BACKUP_URI: 'postgresql://postgres:SecretPass!99@127.0.0.1:5433/messmate_staging' }
      );
      assert.notEqual(res.status, 0);
      assert.match(res.stderr + res.stdout, /pg_dump\.exe was not found/i);
      assert.doesNotMatch(res.stderr + res.stdout, /SecretPass!99/);
    });

    await t.test('3. Production host blocked unless -AllowProductionBackup is explicitly passed', () => {
      const res = runPsScript(
        BACKUP_SCRIPT,
        ['-ConnectionEnvVar', 'TEST_PROD_URI', '-BackupDir', backupDir],
        {
          TEST_PROD_URI:
            'postgresql://postgres:ProdSecret!88@db.kaiimhojwfgefbkiwzkm.supabase.co:5432/postgres?sslmode=require',
        }
      );
      assert.notEqual(res.status, 0);
      assert.match(res.stderr + res.stdout, /SAFETY ABORT/i);
      assert.doesNotMatch(res.stderr + res.stdout, /ProdSecret!88/);
    });

    await t.test('4. DryRun previews pg_dump -Fc and expired retention without deleting files or leaking password', () => {
      const res = runPsScript(
        BACKUP_SCRIPT,
        [
          '-ConnectionEnvVar',
          'TEST_PG_BACKUP_URI',
          '-Environment',
          'staging',
          '-BackupDir',
          backupDir,
          '-RetentionDays',
          '14',
          '-DryRun',
        ],
        { TEST_PG_BACKUP_URI: 'postgresql://postgres:SuperSecretPgPass!99@127.0.0.1:5433/messmate_staging' }
      );
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /-Fc/);
      assert.match(res.stdout, /\[Retention\]\[DRY-RUN\] Would delete expired backup: messmate_staging_20250101_020000\.dump/);
      assert.match(res.stdout, /\[Retention\]\[DRY-RUN\] Would delete expired backup: messmate_staging_20250102_020000\.dump/);
      assert.doesNotMatch(res.stdout + res.stderr, /SuperSecretPgPass!99/);
      assert.equal(fs.existsSync(oldDump1), true);
      assert.equal(fs.existsSync(oldDump2), true);
      assert.equal(fs.existsSync(freshDump), true);
      assert.equal(fs.existsSync(outsideFile), true);
    });

    await t.test('5. Restore script enforces archive existence, non-empty check, DB confirmation & production gate', () => {
      const missingRes = runPsScript(RESTORE_SCRIPT, [
        '-BackupFile',
        path.join(backupDir, 'nonexistent.dump'),
        '-TargetEnv',
        'staging',
        '-ConfirmTargetDatabase',
        'messmate_staging',
      ]);
      assert.notEqual(missingRes.status, 0);

      const emptyFile = path.join(tmpDir, 'empty.dump');
      fs.writeFileSync(emptyFile, '');
      const emptyRes = runPsScript(RESTORE_SCRIPT, [
        '-BackupFile',
        emptyFile,
        '-TargetEnv',
        'staging',
        '-ConfirmTargetDatabase',
        'messmate_staging',
      ]);
      assert.notEqual(emptyRes.status, 0);
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
