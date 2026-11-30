#!/usr/bin/env node
/**
 * TAPIN 迁移执行器
 * 通过 Supabase Management API 按序执行 supabase/migrations/*.sql，
 * 并在 supabase_migrations.schema_migrations 中登记版本。
 *
 * 用法：
 *   node scripts/apply-migrations.mjs            # 执行全部未执行迁移
 *   node scripts/apply-migrations.mjs --status   # 只查看状态
 */
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const token = process.env.SUPABASE_ACCESS_TOKEN;
const projectRef = process.env.SUPABASE_PROJECT_ID;

if (!token || !projectRef) {
  console.error('缺少 SUPABASE_ACCESS_TOKEN 或 SUPABASE_PROJECT_ID');
  process.exit(1);
}

const endpoint = `https://api.supabase.com/v1/projects/${projectRef}/database/query`;

async function runQuery(query) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Management API ${res.status}: ${text.slice(0, 2000)}`);
  }
  if (!text) return null;
  const parsed = JSON.parse(text);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && 'json_build_object' in parsed) {
    return parsed.json_build_object;
  }
  return parsed;
}

await runQuery(`
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version text primary key,
    name text not null,
    statements text[] not null default '{}',
    checksum text,
    applied_at timestamptz not null default now()
  );
`);

const rows = await runQuery(
  `select coalesce(json_agg(json_build_object('version', version, 'name', name, 'checksum', checksum)), '[]') as migrations
     from supabase_migrations.schema_migrations`,
);
const row = Array.isArray(rows) ? rows[0] : rows;
const appliedList = Array.isArray(row?.migrations) ? row.migrations : [];
const applied = new Map(appliedList.map((r) => [r.version, r.checksum]));

const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

if (process.argv.includes('--status')) {
  for (const file of files) {
    const version = file.split('_')[0];
    console.log(`${applied.has(version) ? '✓' : '·'} ${file}`);
  }
  process.exit(0);
}

let count = 0;
for (const file of files) {
  const version = file.split('_')[0];
  const name = file.replace(/^\d+_/, '').replace(/\.sql$/, '');
  const sql = await readFile(path.join(migrationsDir, file), 'utf8');
  const checksum = createHash('sha256').update(sql).digest('hex');

  if (applied.has(version)) {
    if (applied.get(version) && applied.get(version) !== checksum) {
      console.warn(`! ${file} 已执行但内容已变更（checksum 不一致），请使用新迁移修订`);
    } else {
      console.log(`· ${file} 已执行，跳过`);
    }
    continue;
  }

  process.stdout.write(`→ ${file} ... `);
  await runQuery(sql);
  await runQuery(`
    insert into supabase_migrations.schema_migrations (version, name, statements, checksum)
    values ('${version}', '${name.replace(/'/g, "''")}', array[$tapin$${sql}$tapin$], '${checksum}')
    on conflict (version) do nothing;
  `);
  console.log('完成');
  count += 1;
}

console.log(`\n本次执行 ${count} 个迁移，共 ${files.length} 个文件。`);
