// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { deleteProgram, getProgram, listPrograms, saveProgram } from '../src/storage'

beforeEach(() => localStorage.clear())

describe('local program storage', () => {
  it('saves, updates, lists newest first and deletes', async () => {
    const a = saveProgram({ name: 'A', sql: 'SELECT 1' })
    await new Promise((r) => setTimeout(r, 2))
    const b = saveProgram({ name: 'B', sql: 'SELECT 2' })
    expect(listPrograms().map((p) => p.name)).toEqual(['B', 'A'])

    await new Promise((r) => setTimeout(r, 2))
    saveProgram({ id: a.id, name: 'A2', sql: 'SELECT 3' })
    expect(listPrograms().map((p) => p.name)).toEqual(['A2', 'B'])
    expect(getProgram(a.id)?.sql).toBe('SELECT 3')

    deleteProgram(b.id)
    expect(listPrograms()).toHaveLength(1)
  })

  it('survives corrupted storage', () => {
    localStorage.setItem('sql_programs_v1', '{not json')
    expect(listPrograms()).toEqual([])
  })
})
