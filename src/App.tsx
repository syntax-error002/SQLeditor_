import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { Editor } from '@monaco-editor/react'
import { executeSql, exportDatabase, importDatabase, initEngine, isEngineLoaded, warmUpDatabase, resetDatabase } from './db'
import type { ExecutionInfo } from './db'
import { deleteProgram, getProgram, listPrograms, saveProgram } from './storage'
import type { SavedProgram } from './storage'

type ResultViewProps = {
  exec: ExecutionInfo | null
  error: string | null
}

function ResultView({ exec, error }: ResultViewProps) {
  if (error) {
    return <div className="error">{error}</div>
  }
  if (!exec) {
    return <div className="placeholder">Run a query to see results</div>
  }
  return (
    <div className="results">
      <div className="meta">
        <span>Time: {exec.durationMs.toFixed(2)} ms</span>
        <span>Rows: {exec.rowCount}</span>
      </div>
      {exec.results.length === 0 ? (
        <div className="placeholder">No result sets</div>
      ) : (
        exec.results.map((res, idx) => (
          <div key={idx} className="table-wrap">
            <table>
              <thead>
                <tr>
                  {res.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{String(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))
      )}
    </div>
  )
}

function App() {
  const [programs, setPrograms] = useState<SavedProgram[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [name, setName] = useState<string>('Untitled')
  const [sql, setSql] = useState<string>('SELECT * FROM employees;')
  const [exec, setExec] = useState<ExecutionInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string>('Idle')
  const [dirty, setDirty] = useState<boolean>(false)
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false)
  const autoSaveTimer = useRef<number | null>(null)

  useEffect(() => {
    setPrograms(listPrograms())
    setStatus('Loading SQLite engine...')
    initEngine().then(() => warmUpDatabase()).then(() => setStatus('Idle')).catch((e) => {
      console.error('Failed to init SQL.js', e)
      setStatus('Error loading engine')
    })
  }, [])

  const preview = (text: string) => text.split('\n')[0]?.slice(0, 60) || ''

  const loadProgram = useCallback((id: string) => {
    const p = getProgram(id)
    if (!p) return
    setCurrentId(p.id)
    setName(p.name)
    setSql(p.sql)
    setDirty(false)
  }, [])

  const handleSave = useCallback(() => {
    console.log('[SQL Editor] Save clicked')
    const saved = saveProgram({ id: currentId ?? undefined, name: name.trim() || 'Untitled', sql })
    setCurrentId(saved.id)
    setPrograms(listPrograms())
    setDirty(false)
  }, [currentId, name, sql])

  const handleDelete = useCallback(() => {
    if (!currentId) return
    deleteProgram(currentId)
    setPrograms(listPrograms())
    setCurrentId(null)
    setName('Untitled')
    setSql('SELECT * FROM employees;')
    setDirty(false)
  }, [currentId])

  const handleRun = useCallback(async () => {
    console.log('[SQL Editor] Run clicked')
    setError(null)
    setExec(null)
    setStatus('Running...')
    try {
      const result = await executeSql(sql)
      setExec(result)
      setStatus(`Done: ${result.durationMs.toFixed(2)} ms, rows ${result.rowCount}`)
    } catch (e: any) {
      setError(e?.message || String(e))
      setStatus('Error')
    }
  }, [sql])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'enter') {
        e.preventDefault()
        handleRun()
      } else if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        handleSave()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [handleRun, handleSave])

  useEffect(() => {
    if (!dirty) return
    if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current)
    autoSaveTimer.current = window.setTimeout(() => {
      const saved = saveProgram({ id: currentId ?? undefined, name: name.trim() || 'Untitled', sql })
      setCurrentId(saved.id)
      setPrograms(listPrograms())
      setDirty(false)
    }, 800)
    return () => {
      if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current)
    }
  }, [dirty, sql, name, currentId])

  const importDb = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const buf = new Uint8Array(await file.arrayBuffer())
    await importDatabase(buf)
  }

  const exportDb = () => {
    const data = exportDatabase()
    if (!data) return
    const blob = new Blob([data], { type: 'application/octet-stream' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'database.sqlite'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleEditorMount = useCallback((editor: any, monaco: any) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      handleRun()
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      handleSave()
    })
  }, [handleRun, handleSave])

  const getRunnableSql = (editorInstance: any): string => {
    if (!editorInstance) return sql
    const selection = editorInstance.getSelection()
    if (selection && !selection.isEmpty()) {
      const selected = editorInstance.getModel()?.getValueInRange(selection)
      if (selected && selected.trim().length > 0) return selected
    }
    return sql
  }

  return (
    <div className="app">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <h2>Programs</h2>
          <button onClick={() => { setCurrentId(null); setName('Untitled'); setSql('SELECT * FROM employees;') }}>New</button>
        </div>
        <ul className="program-list">
          {programs.map((p) => (
            <li key={p.id} className={currentId === p.id ? 'active' : ''} onClick={() => loadProgram(p.id)}>
              <div className="program-name">{p.name}</div>
              <div className="program-preview">{preview(p.sql)}</div>
              <div className="program-updated">{new Date(p.updatedAt).toLocaleString()}</div>
            </li>
          ))}
        </ul>
      </aside>
      <main className="main">
        <div className="toolbar">
          <button type="button" onClick={() => setSidebarOpen((v) => !v)}>☰</button>
          <input className="title" value={name} onChange={(e) => { setName(e.target.value); setDirty(true) }} placeholder="Program name" />
          <div className="spacer" />
          <div className="status" title="Execution status">{status}</div>
          <input type="file" accept=".sqlite,.db,.sqlite3,application/octet-stream" onChange={importDb} />
          <button type="button" onClick={exportDb}>Export DB</button>
          <button type="button" onClick={handleSave}>Save (Ctrl+S)</button>
          <button type="button" onClick={handleDelete} disabled={!currentId}>Delete</button>
          <button type="button" onClick={async () => { setStatus('Resetting DB...'); await resetDatabase(); setStatus('Idle') }}>Reset DB</button>
          <button type="button" className="run" onClick={handleRun} disabled={!isEngineLoaded()}>Run (Ctrl+Enter)</button>
        </div>
        <div className="editor">
          <Editor
            height="40vh"
            defaultLanguage="sql"
            theme="vs-dark"
            value={sql}
            onChange={(v) => { setSql(v || ''); setDirty(true) }}
            onMount={handleEditorMount}
            options={{ fontSize: 14, minimap: { enabled: false }, wordWrap: 'on', automaticLayout: true }}
          />
        </div>
        <div className="results-wrap">
          <ResultView exec={exec} error={error} />
        </div>
      </main>
      {sidebarOpen && <div className="backdrop" onClick={() => setSidebarOpen(false)} />}
    </div>
  )
}

export default App
