import { describe, expect, it } from 'vitest'
import { executeSql, resetDatabase } from '../src/db'

describe('README examples', () => {
  it('window-function example returns the top earner per department', async () => {
    await resetDatabase()
    const res = await executeSql(`
      SELECT department, name, salary FROM (
        SELECT d.name AS department, e.name, e.salary,
               RANK() OVER (PARTITION BY d.id ORDER BY e.salary DESC) AS r
        FROM employees e JOIN departments d ON d.id = e.department_id
      ) WHERE r = 1 ORDER BY department;`)
    expect(res.results[0].rows.map((r) => r[1])).toEqual(['Alice Johnson', 'Frank Wilson', 'Eva Martinez', 'Carol Davis'])
  })

  it('create-your-own-table example works', async () => {
    const res = await executeSql(`
      CREATE TABLE habits (id INTEGER PRIMARY KEY, name TEXT, streak INTEGER DEFAULT 0);
      INSERT INTO habits (name) VALUES ('Leetcode'), ('Gym');
      SELECT * FROM habits;`)
    expect(res.results[0].rows).toEqual([
      [1, 'Leetcode', 0],
      [2, 'Gym', 0],
    ])
  })
})
