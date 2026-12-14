# 🗄️ SQLeditor_: a SQL playground in your browser

[![CI](https://github.com/syntax-error002/SQLeditor_/actions/workflows/ci.yml/badge.svg)](https://github.com/syntax-error002/SQLeditor_/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-live-6c8cff.svg)](https://syntax-error002.github.io/SQLeditor_/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![SQLite in WebAssembly](https://img.shields.io/badge/SQLite-WebAssembly-003B57.svg)

**Practise SQL with a real SQLite database that runs entirely in your browser.** No install, no server, no account. Open the page, write a query, press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Enter</kbd>.

### 👉 [Open the playground](https://syntax-error002.github.io/SQLeditor_/)

---

## Features

- **Real SQLite** compiled to WebAssembly ([sql.js](https://github.com/sql-js/sql.js)): joins, CTEs, window functions, foreign keys, the lot.
- **Sample data to start with:** `employees` and `departments` tables, reset any time.
- **VS Code's editor:** [Monaco](https://microsoft.github.io/monaco-editor/) with SQL highlighting. Select part of the script to run just that part.
- **Schema explorer:** every table and column in the sidebar, updated as you `CREATE` and `ALTER`. Click a table to query it.
- **Saved queries:** <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>S</kbd> saves to your browser, and edits auto-save.
- **Bring your own database:** open any `.sqlite` / `.db` file, and download your work as a `.sqlite` file.
- **Optional AI tutor:** ask questions in plain English and get SQLite queries you can apply with one click. It sees your schema, uses Google's Gemini API with your own free key, and the key never leaves your browser except to call Google.
- **Optional cloud sync:** connect a Supabase project and users can sign in to sync saved queries ([setup guide](SUPABASE_SETUP.md)).

## Try these

```sql
-- Highest paid person in each department (window function)
SELECT department, name, salary FROM (
  SELECT d.name AS department, e.name, e.salary,
         RANK() OVER (PARTITION BY d.id ORDER BY e.salary DESC) AS r
  FROM employees e JOIN departments d ON d.id = e.department_id
) WHERE r = 1;

-- Make your own table
CREATE TABLE habits (id INTEGER PRIMARY KEY, name TEXT, streak INTEGER DEFAULT 0);
INSERT INTO habits (name) VALUES ('Leetcode'), ('Gym');
SELECT * FROM habits;
```

## Run it locally

```bash
git clone https://github.com/syntax-error002/SQLeditor_.git
cd SQLeditor_
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm test` | Vitest suite: SQLite engine, safe Markdown rendering, AI client, storage and the app itself |
| `npm run lint` | ESLint |
| `npm run build` | Type-check and build into `dist/` |

Cloud sync is off unless you add Supabase keys: `cp .env.example .env` and follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

## How it works

```
src/
├── App.tsx              # UI: editor, results, sidebar, assistant
├── db.ts                # sql.js engine: run queries, schema, import/export
├── ai.ts                # Gemini client (key in localStorage, sent as a header)
├── markdown.ts          # Escapes everything first, then adds basic formatting
├── storage.ts           # Saved queries in localStorage
├── supabase.ts          # Optional cloud client, only created when configured
└── supabasePrograms.ts  # Cloud sync for saved queries
```

A few details that matter:

- **Safe AI output.** Assistant replies are HTML-escaped before any formatting is applied, so a reply can't inject markup or scripts into the page.
- **The wasm file always matches sql.js.** It's imported from the installed package instead of copied into `public/`.
- **Works on any static host.** Relative asset paths mean the same build runs on GitHub Pages, Vercel or Netlify.

## Contributing

Issues and pull requests are welcome. Ideas:

- [ ] More sample datasets (e-commerce, cricket stats)
- [ ] Export results as CSV
- [ ] Practice challenges with expected output

Please run `npm test` and `npm run lint` before opening a PR.

## License

[MIT](LICENSE) © Shaswat Kureel

If this helped you learn SQL, a ⭐ helps other learners find it.
