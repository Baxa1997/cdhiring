import { expect, it, vi } from 'vitest'
import { openDatabase } from './database'

// Every test starts several databases, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

const snapshot = async (db: Awaited<ReturnType<typeof openDatabase>>) =>
  (await db.query<{ data: { version: string; tables: Record<string, unknown[]> } }>('select demo.snapshot() as data')).rows[0].data

it('restores every row, and keeps counting where it stopped', async () => {
  const first = await openDatabase()
  await first.exec(`insert into app.access_log (carrier_id, text) select id, 'x' from app.workspaces where kind = 'carrier'`)
  const saved = await snapshot(first)
  expect(saved.tables['app.drivers']).toHaveLength(12)
  expect(saved.tables['app.calls'].length).toBeGreaterThan(0)

  const second = await openDatabase(structuredClone(saved))
  expect((await snapshot(second)).tables).toEqual(saved.tables)
  await second.exec(`insert into app.access_log (carrier_id, text) select id, 'y' from app.workspaces where kind = 'carrier' limit 1`)
  await second.exec(`insert into app.calls (driver_id, note) values ('DRV-9001', 'z')`)
  const { rows } = await second.query<{ fresh: boolean }>(`select app.next_driver_id() not in (select id from app.drivers) as fresh`)
  expect(rows[0].fresh).toBe(true)
})

it('falls back to the sample data for old or damaged snapshots', async () => {
  const saved = await snapshot(await openDatabase())
  for (const bad of ['nonsense', { version: '1' }, { ...saved, tables: { ...saved.tables, 'app.drivers': [{ id: 'DRV-1' }] } }]) {
    expect((await snapshot(await openDatabase(bad))).tables['app.drivers']).toHaveLength(12)
  }
})
