export type SavedProgram = {
  id: string;
  name: string;
  sql: string;
  updatedAt: number;
};

const STORAGE_KEY = 'sql_programs_v1';

function readAll(): SavedProgram[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as SavedProgram[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(programs: SavedProgram[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(programs));
}

export function listPrograms(): SavedProgram[] {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getProgram(id: string): SavedProgram | undefined {
  return readAll().find((p) => p.id === id);
}

export function saveProgram(program: Omit<SavedProgram, 'id' | 'updatedAt'> & { id?: string }): SavedProgram {
  const programs = readAll();
  const now = Date.now();
  const id = program.id ?? crypto.randomUUID();
  const existingIndex = programs.findIndex((p) => p.id === id);
  const record: SavedProgram = { id, name: program.name, sql: program.sql, updatedAt: now };
  if (existingIndex >= 0) {
    programs[existingIndex] = record;
  } else {
    programs.push(record);
  }
  writeAll(programs);
  return record;
}

export function deleteProgram(id: string): void {
  const programs = readAll().filter((p) => p.id !== id);
  writeAll(programs);
}


