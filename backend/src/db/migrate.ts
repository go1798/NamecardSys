import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_HASH_KEY = 'schema_sha256';

export function computeSchemaHash(schemaSql: string): string {
  return crypto.createHash('sha256').update(schemaSql, 'utf-8').digest('hex');
}

export async function applySchema(
  options: { seed?: boolean; force?: boolean } = {}
): Promise<{ skipped: boolean; hash: string }> {
  const candidates = [
    path.resolve(__dirname, '../../../database/schema.sql'),
    path.resolve(process.cwd(), '../database/schema.sql'),
    path.resolve(process.cwd(), 'database/schema.sql'),
  ];

  let schemaPath: string | null = null;
  for (const p of candidates) {
    try {
      await fs.access(p);
      schemaPath = p;
      break;
    } catch {
      // try next candidate
    }
  }

  if (!schemaPath) {
    throw new Error(`找不到 database/schema.sql（已檢查：${candidates.join(', ')}）`);
  }

  const schemaSql = await fs.readFile(schemaPath, 'utf-8');
  const hash = computeSchemaHash(schemaSql);

  // 比對已記錄的 schema SHA-256 指紋：未變動時直接跳過重複 DDL，避免每次重啟取 ACCESS EXCLUSIVE 鎖
  if (!options.force) {
    try {
      const existing = await pool.query<{ value: string }>(
        `SELECT value FROM app_settings WHERE key = $1 LIMIT 1`,
        [SCHEMA_HASH_KEY]
      );
      if (existing.rows[0]?.value === hash) {
        console.log(`[Migrate] Schema unchanged (${hash.slice(0, 12)}), skipping DDL.`);
        if (options.seed) {
          const seedPath = path.resolve(path.dirname(schemaPath), 'seed.sql');
          const seedSql = await fs.readFile(seedPath, 'utf-8');
          await pool.query(seedSql);
        }
        return { skipped: true, hash };
      }
    } catch {
      // 首次初始化時 app_settings 尚未建立，繼續執行完整 schema.sql
    }
  }

  console.log(`[Migrate] Applying idempotent schema from ${schemaPath} (${hash.slice(0, 12)})`);
  await pool.query(schemaSql);
  await pool.query(
    `
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ($1, $2, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `,
    [SCHEMA_HASH_KEY, hash]
  );
  console.log('[Migrate] Schema applied successfully.');

  if (options.seed) {
    const seedPath = path.resolve(path.dirname(schemaPath), 'seed.sql');
    console.log(`[Migrate] Reading seed from ${seedPath}`);
    const seedSql = await fs.readFile(seedPath, 'utf-8');
    await pool.query(seedSql);
    console.log('[Migrate] Seed data inserted successfully.');
  }

  return { skipped: false, hash };
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  applySchema({
    seed: process.argv.includes('--seed'),
    force: process.argv.includes('--force'),
  })
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[Migrate] Failed:', err);
      await pool.end();
      process.exit(1);
    });
}
