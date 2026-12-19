import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance = null;

function resolveLocalDbPath() {
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  if (process.env.VERCEL) return '/tmp/hkj-pos.db';
  return path.resolve(process.cwd(), 'data', 'pos.db');
}

function createSqliteAdapter(dbPath) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec('PRAGMA busy_timeout = 5000;');
  try {
    if (!process.env.VERCEL) {
      raw.exec('PRAGMA journal_mode = WAL;');
    }
  } catch {
    // Ignore WAL failure on read-only or special filesystems
  }

  let txQueue = Promise.resolve();

  const makeRunner = () => ({
    async exec(sql) {
      raw.exec(sql);
    },
    async get(sql, params = []) {
      const stmt = raw.prepare(sql);
      return stmt.get(...params) ?? null;
    },
    async all(sql, params = []) {
      const stmt = raw.prepare(sql);
      return stmt.all(...params);
    },
    async run(sql, params = []) {
      const stmt = raw.prepare(sql);
      const res = stmt.run(...params);
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
      };
    },
  });

  const base = makeRunner();

  return {
    mode: process.env.VERCEL ? 'vercel-ephemeral-sqlite' : 'local-sqlite',
    persistent: !process.env.VERCEL,
    dbPath,
    raw,
    ...base,
    async transaction(fn) {
      const prev = txQueue;
      let release;
      txQueue = new Promise((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        raw.exec('BEGIN IMMEDIATE');
        const result = await fn(base);
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        release();
      }
    },
    async checkpointAndGetBuffer() {
      try {
        raw.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // ignore if not WAL
      }
      return fs.readFileSync(dbPath);
    },
  };
}

async function createTursoAdapter(url, authToken) {
  const { createClient } = await import('@libsql/client');
  const client = createClient({ url, authToken });

  const normalizeRow = (row) => {
    if (!row) return null;
    const obj = {};
    for (const key of Object.keys(row)) {
      if (Number.isNaN(Number(key))) {
        obj[key] = row[key];
      }
    }
    return obj;
  };

  const wrapClient = (executor) => ({
    async exec(sql) {
      await executor.executeMultiple(sql);
    },
    async get(sql, params = []) {
      const res = await executor.execute({ sql, args: params });
      return res.rows.length > 0 ? normalizeRow(res.rows[0]) : null;
    },
    async all(sql, params = []) {
      const res = await executor.execute({ sql, args: params });
      return res.rows.map(normalizeRow);
    },
    async run(sql, params = []) {
      const res = await executor.execute({ sql, args: params });
      return {
        changes: Number(res.rowsAffected ?? 0),
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
      };
    },
  });

  const base = wrapClient(client);

  return {
    mode: 'turso-libsql',
    persistent: true,
    dbPath: url,
    raw: client,
    ...base,
    async transaction(fn) {
      const tx = await client.transaction('write');
      try {
        const txRunner = {
          async exec(sql) {
            await tx.execute(sql);
          },
          async get(sql, params = []) {
            const res = await tx.execute({ sql, args: params });
            return res.rows.length > 0 ? normalizeRow(res.rows[0]) : null;
          },
          async all(sql, params = []) {
            const res = await tx.execute({ sql, args: params });
            return res.rows.map(normalizeRow);
          },
          async run(sql, params = []) {
            const res = await tx.execute({ sql, args: params });
            return {
              changes: Number(res.rowsAffected ?? 0),
              lastInsertRowid: Number(res.lastInsertRowid ?? 0),
            };
          },
        };
        const result = await fn(txRunner);
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // ignore
        }
        throw err;
      }
    },
    async checkpointAndGetBuffer() {
      return null;
    },
  };
}

export async function getDb() {
  if (dbInstance) return dbInstance;

  if (process.env.TURSO_DATABASE_URL) {
    dbInstance = await createTursoAdapter(
      process.env.TURSO_DATABASE_URL,
      process.env.TURSO_AUTH_TOKEN
    );
  } else {
    dbInstance = createSqliteAdapter(resolveLocalDbPath());
  }
  return dbInstance;
}

export function resetDbForTests() {
  if (dbInstance?.raw && typeof dbInstance.raw.close === 'function') {
    try {
      dbInstance.raw.close();
    } catch {
      // ignore
    }
  }
  dbInstance = null;
}
