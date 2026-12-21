import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import * as schema from './schema.js';

export const DEFAULT_MIGRATIONS_FOLDER = path.resolve(process.cwd(), 'drizzle');

/**
 * Ensure parent directory exists for a local `file:` libSQL URL.
 * @param {string} url
 */
function ensureSqliteDir(url) {
  if (!url.startsWith('file:') || url === 'file::memory:' || url === ':memory:') return;
  const filePath = url.slice('file:'.length).split('?')[0];
  if (!filePath || filePath === ':memory:') return;
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * Create a libSQL + Drizzle instance and prepare pragmas/migrations.
 * Useful both in production and in isolated `:memory:` tests.
 *
 * @param {string} [url]
 * @param {{ migrationsFolder?: string, runMigrations?: boolean }} [options]
 */
export async function initDb(
  url = process.env.DATABASE_URL || 'file:./data/dev.db',
  { migrationsFolder = DEFAULT_MIGRATIONS_FOLDER, runMigrations = true } = {}
) {
  ensureSqliteDir(url);
  const client = createClient({ url });

  // Enable foreign keys and WAL mode for reliable concurrent reads/writes
  await client.execute('PRAGMA foreign_keys = ON');
  if (url.startsWith('file:') && !url.includes(':memory:')) {
    await client.execute('PRAGMA journal_mode = WAL');
    await client.execute('PRAGMA busy_timeout = 5000');
  }

  const db = drizzle({ client, schema });

  if (runMigrations && fs.existsSync(migrationsFolder)) {
    await migrate(db, { migrationsFolder });
  }

  return { db, client };
}

/** @type {Promise<{ db: ReturnType<typeof drizzle>, client: ReturnType<typeof createClient> }> | null} */
let singletonPromise = null;

/**
 * Get the singleton app database instance, running SQL migrations once on first call.
 */
export async function getDb() {
  if (!singletonPromise) {
    singletonPromise = initDb(process.env.DATABASE_URL || 'file:./data/dev.db');
  }
  const { db } = await singletonPromise;
  return db;
}

/**
 * Synchronous lazy proxy for Better Auth adapter initialization.
 * Call `await getDb()` during startup/request hook before queries execute.
 */
let syncClient = null;
let syncDb = null;

export function getSyncDb() {
  if (!syncDb) {
    const url = process.env.DATABASE_URL || 'file:./data/dev.db';
    ensureSqliteDir(url);
    syncClient = createClient({ url });
    syncDb = drizzle({ client: syncClient, schema });
  }
  return syncDb;
}

/** @type {Promise<void> | null} */
let bootPromise = null;

/**
 * Run PRAGMAs and Drizzle migrations once per process on the shared syncDb client.
 */
export function ensureDbReady() {
  if (!bootPromise) {
    bootPromise = (async () => {
      const db = getSyncDb();
      await syncClient.execute('PRAGMA foreign_keys = ON');
      const url = process.env.DATABASE_URL || 'file:./data/dev.db';
      if (url.startsWith('file:') && !url.includes(':memory:')) {
        await syncClient.execute('PRAGMA journal_mode = WAL');
        await syncClient.execute('PRAGMA busy_timeout = 5000');
      }
      if (fs.existsSync(DEFAULT_MIGRATIONS_FOLDER)) {
        await migrate(db, { migrationsFolder: DEFAULT_MIGRATIONS_FOLDER });
      }
    })().catch((err) => {
      bootPromise = null;
      throw err;
    });
  }
  return bootPromise;
}

export { schema };
