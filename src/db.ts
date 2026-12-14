import initSqlJs from 'sql.js';
import type { Database, SqlJsConfig, SqlJsStatic, SqlValue } from 'sql.js';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;
let sqlJsInstance: SqlJsStatic | null = null;
let dbInstance: Database | null = null;
let engineConfig: SqlJsConfig | undefined;

export const SAMPLE_SCHEMA = `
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

export const SAMPLE_DATA = `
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

export type Cell = string | number | null | Uint8Array;

export type QueryResult = {
  columns: string[];
  rows: Cell[][];
};

export type ExecutionInfo = {
  durationMs: number;
  /** Rows in the last result set, or rows changed when the last statement returned nothing. */
  rowCount: number;
  /** Rows inserted, updated or deleted by the last write statement. */
  changes: number;
  results: QueryResult[];
};

export type TableInfo = {
  name: string;
  columns: { name: string; type: string; pk: boolean }[];
};

/**
 * Tell the engine where to find sql-wasm.wasm. The browser build passes the
 * bundled asset URL; tests in Node use the default lookup.
 */
export function configureEngine(config: SqlJsConfig | undefined): void {
  engineConfig = config;
}

function ensureSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs(engineConfig).then((SQL) => {
      sqlJsInstance = SQL;
      return SQL;
    });
    sqlJsPromise.catch(() => {
      sqlJsPromise = null;
    });
  }
  return sqlJsPromise;
}

export function isEngineLoaded(): boolean {
  return sqlJsInstance !== null;
}

export async function initEngine(): Promise<void> {
  await ensureSqlJs();
}

function createSampleDatabase(SQL: SqlJsStatic): Database {
  const db = new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SAMPLE_SCHEMA);
  db.exec(SAMPLE_DATA);
  return db;
}

export async function getDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;
  const SQL = await ensureSqlJs();
  dbInstance = createSampleDatabase(SQL);
  return dbInstance;
}

export async function warmUpDatabase(): Promise<void> {
  await getDatabase();
}

export async function executeSql(sql: string): Promise<ExecutionInfo> {
  const db = await getDatabase();
  const start = performance.now();
  const results: QueryResult[] = db.exec(sql).map((r) => ({
    columns: r.columns,
    rows: r.values as Cell[][],
  }));
  const durationMs = performance.now() - start;
  const changes = db.getRowsModified();
  const last = results[results.length - 1];
  return {
    durationMs,
    rowCount: last ? last.rows.length : changes,
    changes,
    results,
  };
}

/** Tables and their columns, for the schema panel and the AI assistant. */
export async function getSchema(): Promise<TableInfo[]> {
  const db = await getDatabase();
  const tables = db.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  if (tables.length === 0) return [];
  return tables[0].values.map(([name]) => {
    const tableName = String(name);
    const info = db.exec(`PRAGMA table_info(${quoteIdentifier(tableName)})`);
    const columns = info.length
      ? info[0].values.map((row: SqlValue[]) => ({
          name: String(row[1]),
          type: String(row[2] || ''),
          pk: Number(row[5]) > 0,
        }))
      : [];
    return { name: tableName, columns };
  });
}

/** Compact text version of the schema, e.g. for an AI prompt. */
export function describeSchema(tables: TableInfo[]): string {
  return tables
    .map((t) => `${t.name}(${t.columns.map((c) => `${c.name} ${c.type}${c.pk ? ' PRIMARY KEY' : ''}`.trim()).join(', ')})`)
    .join('\n');
}

export function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export async function resetDatabase(): Promise<void> {
  const SQL = await ensureSqlJs();
  dbInstance?.close();
  dbInstance = createSampleDatabase(SQL);
}

export function exportDatabase(): Uint8Array | null {
  if (!dbInstance) return null;
  return dbInstance.export();
}

/** Replace the current database with an uploaded SQLite file. Throws if the file isn't SQLite. */
export async function importDatabase(data: Uint8Array): Promise<void> {
  const SQL = await ensureSqlJs();
  const candidate = new SQL.Database(data);
  try {
    candidate.exec("SELECT count(*) FROM sqlite_master");
  } catch (error) {
    candidate.close();
    throw new Error('That file is not a valid SQLite database.', { cause: error });
  }
  dbInstance?.close();
  dbInstance = candidate;
}

/** Format a cell for display in the results table. */
export function formatCell(cell: Cell): string {
  if (cell === null) return 'NULL';
  if (cell instanceof Uint8Array) return `<BLOB ${cell.length} bytes>`;
  return String(cell);
}
