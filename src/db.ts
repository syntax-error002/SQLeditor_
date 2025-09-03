import initSqlJs from 'sql.js';
import type { Database, SqlJsStatic } from 'sql.js';

let sqlJsInstance: SqlJsStatic | null = null;
let dbInstance: Database | null = null;

const SAMPLE_SCHEMA = `
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT,
  salary INTEGER,
  department_id INTEGER,
  FOREIGN KEY(department_id) REFERENCES departments(id)
);
`;

const SAMPLE_DATA = `
INSERT INTO departments (id, name) VALUES
  (1, 'Engineering'),
  (2, 'Sales'),
  (3, 'HR'),
  (4, 'Finance')
ON CONFLICT(id) DO NOTHING;

INSERT INTO employees (id, name, title, salary, department_id) VALUES
  (1, 'Alice Johnson', 'Senior Engineer', 150000, 1),
  (2, 'Bob Smith', 'Engineer', 120000, 1),
  (3, 'Carol Davis', 'Sales Manager', 110000, 2),
  (4, 'David Lee', 'Sales Associate', 80000, 2),
  (5, 'Eva Martinez', 'HR Generalist', 90000, 3),
  (6, 'Frank Wilson', 'CFO', 200000, 4)
ON CONFLICT(id) DO NOTHING;
`;

export type QueryResult = {
  columns: string[];
  rows: (string | number | null)[][];
};

export type ExecutionInfo = {
  durationMs: number;
  rowCount: number;
  results: QueryResult[];
};

async function ensureSqlJs(): Promise<SqlJsStatic> {
  if (sqlJsInstance) return sqlJsInstance;
  sqlJsInstance = await initSqlJs({
    locateFile: (_file: string) => `/sql-wasm.wasm`,
  });
  return sqlJsInstance;
}

export function isEngineLoaded(): boolean {
  return sqlJsInstance !== null;
}

export async function initEngine(): Promise<void> {
  await ensureSqlJs();
}

export async function getDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;
  const SQL = await ensureSqlJs();
  dbInstance = new SQL.Database();
  // Initialize schema and sample data
  dbInstance.exec(SAMPLE_SCHEMA);
  dbInstance.exec(SAMPLE_DATA);
  return dbInstance;
}

export async function warmUpDatabase(): Promise<void> {
  await getDatabase();
}

export async function executeSql(sql: string): Promise<ExecutionInfo> {
  const db = await getDatabase();
  const start = performance.now();
  let execResults: QueryResult[] = [];
  try {
    const results = db.exec(sql);
    execResults = results.map((r: any) => ({
      columns: r.columns,
      rows: r.values as (string | number | null)[][],
    }));
  } catch (error) {
    throw error;
  } finally {
    // no-op
  }
  const durationMs = performance.now() - start;
  const last = execResults[execResults.length - 1];
  return {
    durationMs,
    rowCount: last ? last.rows.length : 0,
    results: execResults,
  };
}

export async function resetDatabase(): Promise<void> {
  // Re-create a fresh DB with sample data
  dbInstance = null;
  const SQL = await ensureSqlJs();
  dbInstance = new SQL.Database();
  dbInstance.exec(SAMPLE_SCHEMA);
  dbInstance.exec(SAMPLE_DATA);
}

export function exportDatabase(): Uint8Array | null {
  if (!dbInstance) return null;
  return dbInstance.export();
}

export async function importDatabase(data: Uint8Array): Promise<void> {
  const SQL = await ensureSqlJs();
  dbInstance = new SQL.Database(data);
}


