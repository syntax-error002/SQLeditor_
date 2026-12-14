import { beforeEach, describe, expect, it } from 'vitest'
import {
  describeSchema,
  executeSql,
  exportDatabase,
  formatCell,
  getSchema,
  importDatabase,
  quoteIdentifier,
  resetDatabase,
} from '../src/db'

beforeEach(async () => {
  await resetDatabase()
})

describe('sample database', () => {
  it('ships with departments and employees', async () => {
    const res = await executeSql('SELECT count(*) AS n FROM employees')
    expect(res.results[0].columns).toEqual(['n'])
    expect(res.results[0].rows[0][0]).toBe(6)
  })

  it('supports joins', async () => {
    const res = await executeSql(`
      SELECT d.name, count(*) FROM employees e JOIN departments d ON d.id = e.department_id
      GROUP BY d.name ORDER BY d.name`)
    expect(res.results[0].rows).toEqual([
      ['Engineering', 2],
      ['Finance', 1],
      ['HR', 1],
      ['Sales', 2],
    ])
  })

  it('does not expose internal tables', async () => {
    const tables = (await getSchema()).map((t) => t.name)
    expect(tables).toEqual(['departments', 'employees'])
  })
})

describe('executeSql', () => {
  it('returns every result set for multiple statements', async () => {
    const res = await executeSql('SELECT 1 AS a; SELECT 2 AS b, 3 AS c;')
    expect(res.results).toHaveLength(2)
    expect(res.results[1].columns).toEqual(['b', 'c'])
    expect(res.rowCount).toBe(1)
  })

  it('reports rows changed for writes', async () => {
    const res = await executeSql("UPDATE employees SET salary = salary + 1 WHERE department_id = 1")
    expect(res.results).toHaveLength(0)
    expect(res.changes).toBe(2)
    expect(res.rowCount).toBe(2)
  })

  it('throws SQLite errors with a useful message', async () => {
    await expect(executeSql('SELECT * FROM nope')).rejects.toThrow(/no such table: nope/)
  })

  it('enforces foreign keys', async () => {
    await expect(
      executeSql("INSERT INTO employees (id, name, department_id) VALUES (99, 'X', 42)")
    ).rejects.toThrow(/FOREIGN KEY/)
  })
})

describe('schema', () => {
  it('lists columns and primary keys, including new tables', async () => {
    await executeSql('CREATE TABLE "weird ""name""" (id INTEGER PRIMARY KEY, score REAL)')
    const schema = await getSchema()
    const weird = schema.find((t) => t.name === 'weird "name"')
    expect(weird?.columns).toEqual([
      { name: 'id', type: 'INTEGER', pk: true },
      { name: 'score', type: 'REAL', pk: false },
    ])
    expect(describeSchema(schema)).toContain('employees(id INTEGER PRIMARY KEY, name TEXT')
  })

  it('quotes identifiers safely', () => {
    expect(quoteIdentifier('a"b')).toBe('"a""b"')
  })
})

describe('reset, export and import', () => {
  it('reset restores the sample data', async () => {
    await executeSql('DELETE FROM employees')
    await resetDatabase()
    const res = await executeSql('SELECT count(*) FROM employees')
    expect(res.results[0].rows[0][0]).toBe(6)
  })

  it('round-trips through export and import', async () => {
    await executeSql("CREATE TABLE notes (t TEXT); INSERT INTO notes VALUES ('hello')")
    const bytes = exportDatabase()
    expect(bytes).toBeInstanceOf(Uint8Array)
    await resetDatabase()
    await importDatabase(bytes!)
    const res = await executeSql('SELECT t FROM notes')
    expect(res.results[0].rows[0][0]).toBe('hello')
  })

  it('rejects files that are not SQLite and keeps the current database', async () => {
    await expect(importDatabase(new TextEncoder().encode('definitely not sqlite, just some text here'))).rejects.toThrow(
      /not a valid SQLite database/
    )
    const res = await executeSql('SELECT count(*) FROM employees')
    expect(res.results[0].rows[0][0]).toBe(6)
  })
})

describe('formatCell', () => {
  it('shows NULL and blobs readably', () => {
    expect(formatCell(null)).toBe('NULL')
    expect(formatCell(new Uint8Array(3))).toBe('<BLOB 3 bytes>')
    expect(formatCell(4.5)).toBe('4.5')
  })
})
