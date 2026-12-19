import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance = null;

function resolveLocalDbPath() {
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  if (process.env.VERCEL) return '/tmp/hkj-platform.db';
  return path.resolve(process.cwd(), 'data', 'pos.db');
}

function convertPlaceholdersToPg(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function maybeAddReturningId(pgSql) {
  const trimmed = pgSql.trim().replace(/;+$/, '');
  const upper = trimmed.toUpperCase();
  if (!upper.startsWith('INSERT INTO ')) return trimmed;
  if (upper.includes(' RETURNING ')) return trimmed;
  // Tables without serial id column
  if (/^INSERT\s+INTO\s+(SETTINGS|COUNTERS)\b/i.test(trimmed)) return trimmed;
  return `${trimmed} RETURNING id`;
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
    // ignore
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
    dialect: 'sqlite',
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
          // ignore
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
        // ignore
      }
      return fs.readFileSync(dbPath);
    },
  };
}

async function createPostgresAdapter(connectionString) {
  const { Pool } = await import('pg');
  const pool = new Pool({
    connectionString,
    ssl:
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
  });

  const wrapClient = (client) => ({
    async exec(sql) {
      await client.query(sql);
    },
    async get(sql, params = []) {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await client.query(pgSql, params);
      return res.rows[0] ?? null;
    },
    async all(sql, params = []) {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await client.query(pgSql, params);
      return res.rows;
    },
    async run(sql, params = []) {
      const pgSql = maybeAddReturningId(convertPlaceholdersToPg(sql));
      const res = await client.query(pgSql, params);
      return {
        changes: Number(res.rowCount ?? 0),
        lastInsertRowid: res.rows?.[0]?.id ? Number(res.rows[0].id) : 0,
      };
    },
  });

  const base = wrapClient(pool);

  return {
    dialect: 'postgres',
    mode: 'managed-postgresql',
    persistent: true,
    dbPath: 'PostgreSQL Cloud Database',
    raw: pool,
    ...base,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrapClient(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async checkpointAndGetBuffer() {
      return null;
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
      if (Number.isNaN(Number(key))) obj[key] = row[key];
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
    dialect: 'sqlite',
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

  const pgUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (pgUrl) {
    dbInstance = await createPostgresAdapter(pgUrl);
  } else if (process.env.TURSO_DATABASE_URL) {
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
  if (dbInstance?.raw) {
    if (typeof dbInstance.raw.close === 'function') {
      try {
        dbInstance.raw.close();
      } catch {
        // ignore
      }
    } else if (typeof dbInstance.raw.end === 'function') {
      try {
        dbInstance.raw.end();
      } catch {
        // ignore
      }
    }
  }
  dbInstance = null;
}
