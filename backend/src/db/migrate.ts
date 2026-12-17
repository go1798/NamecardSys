import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function applySchema(options: { seed?: boolean } = {}): Promise<void> {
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

  console.log(`[Migrate] Applying idempotent schema from ${schemaPath}`);
  const schemaSql = await fs.readFile(schemaPath, 'utf-8');
  await pool.query(schemaSql);
  console.log('[Migrate] Schema applied successfully.');

  if (options.seed) {
    const seedPath = path.resolve(path.dirname(schemaPath), 'seed.sql');
    console.log(`[Migrate] Reading seed from ${seedPath}`);
    const seedSql = await fs.readFile(seedPath, 'utf-8');
    await pool.query(seedSql);
    console.log('[Migrate] Seed data inserted successfully.');
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  applySchema({ seed: process.argv.includes('--seed') })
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
