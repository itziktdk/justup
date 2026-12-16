import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Pool } = pg

export const dbEnabled = process.env.DATABASE_ENABLED === 'true'

/** Azure Database for PostgreSQL Flexible Server requires TLS from all clients. */
export function postgresSsl(): pg.ConnectionConfig['ssl'] {
  return { rejectUnauthorized: true }
}

let pool: pg.Pool | null = null

export function getPool(): pg.Pool {
  if (!dbEnabled) {
    throw new Error('Database not configured')
  }
  if (!pool) {
    const host = process.env.POSTGRES_HOST
    const user = process.env.POSTGRES_USER ?? 'justupadmin'
    const password = process.env.POSTGRES_PASSWORD
    const database = process.env.POSTGRES_DB ?? 'justup'
    if (!host || !password) {
      throw new Error('POSTGRES_HOST and POSTGRES_PASSWORD are required')
    }
    pool = new Pool({
      host,
      user,
      password,
      database,
      port: Number(process.env.POSTGRES_PORT ?? 5432),
      ssl: postgresSsl(),
      max: 10,
    })
  }
  return pool
}

async function coreSchemaReady(client: pg.Pool | pg.PoolClient): Promise<boolean> {
  const reg = await client.query<{ users: string | null }>(
    `SELECT to_regclass('public.users') AS users`,
  )
  return Boolean(reg.rows[0]?.users)
}

export async function pingDatabase(): Promise<boolean> {
  if (!dbEnabled) return false
  await getPool().query('SELECT 1')
  if (!(await coreSchemaReady(getPool()))) {
    throw new Error('users table missing (migrations incomplete)')
  }
  return true
}

export async function migrate(): Promise<void> {
  if (!dbEnabled) {
    console.log('db: skipped migrations (DATABASE_ENABLED is not true)')
    return
  }
  const client = await getPool().connect()
  try {
    const here = dirname(fileURLToPath(import.meta.url))
    const sqlPath = join(here, '../migrations/001_init.sql')
    const sql = readFileSync(sqlPath, 'utf8')
    await client.query('BEGIN')
    const migSqlFile: Record<string, string> = {
      '002_tenant_meta': '002_tenant_meta.sql',
      '003_tenant_deleting': '003_tenant_deleting.sql',
      '004_telegram_sync': '004_telegram_sync.sql',
      '005_plugins': '005_plugins.sql',
    }
    for (const mig of [
      '001_init',
      '002_tenant_meta',
      '003_tenant_deleting',
      '004_telegram_sync',
      '005_plugins',
    ] as const) {
      if (mig === '001_init' && (await coreSchemaReady(client))) {
        const existing = await client.query<{ id: string }>(
          'SELECT id FROM schema_migrations WHERE id = $1',
          [mig],
        )
        if (!existing.rowCount) {
          await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [mig])
        }
        continue
      }
      if (mig === '002_tenant_meta') {
        const col = await client.query(
          `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tenants' AND column_name = 'gateway_token_enc'`,
        )
        if (col.rowCount) {
          const existing = await client.query<{ id: string }>(
            'SELECT id FROM schema_migrations WHERE id = $1',
            [mig],
          )
          if (!existing.rowCount) {
            await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [mig])
          }
          continue
        }
      }
      if (mig === '004_telegram_sync') {
        const col = await client.query(
          `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'channels' AND column_name = 'updated_at'`,
        )
        if (col.rowCount) {
          const existing = await client.query<{ id: string }>(
            'SELECT id FROM schema_migrations WHERE id = $1',
            [mig],
          )
          if (!existing.rowCount) {
            await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [mig])
          }
          continue
        }
      }
      if (mig === '005_plugins') {
        const col = await client.query(
          `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_plugin_connections'`,
        )
        if (col.rowCount) {
          const existing = await client.query<{ id: string }>(
            'SELECT id FROM schema_migrations WHERE id = $1',
            [mig],
          )
          if (!existing.rowCount) {
            await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [mig])
          }
          continue
        }
      }
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM schema_migrations WHERE id = $1',
        [mig],
      )
      if (existing.rowCount) continue
      if (mig === '001_init') {
        await client.query(sql)
      } else {
        await client.query(readFileSync(join(here, '../migrations', migSqlFile[mig]), 'utf8'))
      }
      await client.query(
        `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
        [mig],
      )
    }
    await client.query('COMMIT')
    console.log('db: migrations up to date')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}