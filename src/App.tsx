import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import './App.css'
import { Editor } from '@monaco-editor/react'
import type { OnMount } from '@monaco-editor/react'
import {
  describeSchema,
  executeSql,
  exportDatabase,
  formatCell,
  getSchema,
  importDatabase,
  initEngine,
  quoteIdentifier,
  resetDatabase,
  warmUpDatabase,
} from './db'
import type { ExecutionInfo, TableInfo } from './db'
import { deleteProgram, listPrograms, saveProgram } from './storage'
import type { SavedProgram } from './storage'
import { getSupabase, isCloudConfigured } from './supabase'
import { deleteUserProgram, fetchUserPrograms, saveUserProgram } from './supabasePrograms'
import AuthGate from './AuthGate'
import NameEntryModal from './NameEntryModal'
import { DEFAULT_MODEL, MissingApiKeyError, getAiApiKey, getAiModel, setAiApiKey, setAiModel } from './ai'
import type { ChatMessage } from './ai'
import { firstCodeBlock, renderMarkdown } from './markdown'

const DEFAULT_SQL = `-- Welcome to SQLeditor_! Press Ctrl/Cmd + Enter to run.
SELECT e.name, e.title, d.name AS department, e.salary
FROM employees e
JOIN departments d ON d.id = e.department_id
ORDER BY e.salary DESC;`

const REPO_URL = 'https://github.com/syntax-error002/SQLeditor_'

type ResultViewProps = {
  exec: ExecutionInfo | null
  error: string | null
}

function ResultView({ exec, error }: ResultViewProps) {
  if (error) {
    return (
      <div className="error" role="alert">
        {error}
      </div>
    )
  }
  if (!exec) {
    return <div className="placeholder">Run a query to see results</div>
  }

  return (
    <div className="results">
      <div className="meta">
        <span>Time: {exec.durationMs.toFixed(2)} ms</span>
        <span>{exec.results.length > 0 ? `Rows: ${exec.rowCount}` : `Rows changed: ${exec.changes}`}</span>
      </div>
      {exec.results.length === 0 ? (
        <div className="placeholder">Statement ran. It returned no rows.</div>
      ) : (
        exec.results.map((res, idx) => (
          <div key={idx} className="table-wrap">
            <table>
              <thead>
                <tr>
                  {res.columns.map((c, cIdx) => (
                    <th key={`${c}-${cIdx}`}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className={cell === null ? 'null-cell' : undefined}>
                        {formatCell(cell)}
                      </td>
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
  const [programs, setPrograms] = useState<SavedProgram[]>(() => listPrograms())
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [name, setName] = useState<string>('Untitled')
  const [sql, setSql] = useState<string>(DEFAULT_SQL)
  const [exec, setExec] = useState<ExecutionInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string>('Loading SQLite engine...')
  const [engineReady, setEngineReady] = useState<boolean>(false)
  const [schema, setSchema] = useState<TableInfo[]>([])
  const [dirty, setDirty] = useState<boolean>(false)
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false)
  const [isLoading, setIsLoading] = useState<boolean>(false)

  // Assistant
  const [chatOpen, setChatOpen] = useState<boolean>(false)
  const [aiThinking, setAiThinking] = useState<boolean>(false)
  const [chatInput, setChatInput] = useState<string>('How do I find the highest paid person in each department?')
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { role: 'model', text: 'Hi! Ask me anything about SQL. I can see your tables, write queries and explain results.' },
  ])
  const [hasApiKey, setHasApiKey] = useState<boolean>(() => getAiApiKey() !== null)
  const [apiKeyDraft, setApiKeyDraft] = useState<string>('')
  const [modelDraft, setModelDraft] = useState<string>(() => getAiModel())

  // Optional cloud sync
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [userName, setUserName] = useState<string>('')
  const [showAuth, setShowAuth] = useState<boolean>(false)
  const [showNameModal, setShowNameModal] = useState<boolean>(false)
  const signedIn = userEmail !== null

  const editorRef = useRef<Parameters<OnMount>[0] | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const refreshSchema = useCallback(async () => {
    try {
      setSchema(await getSchema())
    } catch (e) {
      console.error('Could not read schema', e)
    }
  }, [])

  // Start the SQLite engine.
  useEffect(() => {
    initEngine()
      .then(() => warmUpDatabase())
      .then(() => {
        setEngineReady(true)
        setStatus('Ready')
        return refreshSchema()
      })
      .catch((e) => {
        console.error('Failed to load sql.js', e)
        setStatus('Could not load the SQLite engine. Please reload the page.')
      })
  }, [refreshSchema])

  const reloadPrograms = useCallback(async (cloud: boolean) => {
    if (!cloud) {
      setPrograms(listPrograms())
      return
    }
    setIsLoading(true)
    try {
      const remote = await fetchUserPrograms()
      setPrograms(remote.length > 0 ? remote : listPrograms())
    } finally {
      setIsLoading(false)
    }
  }, [])

  // Follow the sign-in state when cloud sync is configured.
  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return
    const apply = (email: string | null) => {
      setUserEmail(email)
      if (email) {
        setShowAuth(false)
        const storedName = localStorage.getItem(`userName_${email}`)
        if (storedName) setUserName(storedName)
        else setShowNameModal(true)
      } else {
        setUserName('')
        setShowNameModal(false)
      }
      void reloadPrograms(Boolean(email))
    }
    supabase.auth.getSession().then(({ data: { session } }) => apply(session?.user?.email ?? null))
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => apply(session?.user?.email ?? null))
    return () => subscription.unsubscribe()
  }, [reloadPrograms])

  const persist = useCallback(
    async (program: { id?: string; name: string; sql: string }): Promise<{ saved: SavedProgram; where: string }> => {
      if (signedIn) {
        const remote = await saveUserProgram(program)
        if (remote) return { saved: remote, where: 'Saved to your account' }
      }
      return { saved: saveProgram(program), where: signedIn ? 'Saved on this device (sync failed)' : 'Saved on this device' }
    },
    [signedIn]
  )

  const handleSave = useCallback(async () => {
    setIsLoading(true)
    try {
      const { saved, where } = await persist({ id: currentId ?? undefined, name: name.trim() || 'Untitled', sql })
      setCurrentId(saved.id)
      setDirty(false)
      setStatus(where)
      await reloadPrograms(signedIn)
    } finally {
      setIsLoading(false)
    }
  }, [currentId, name, sql, persist, reloadPrograms, signedIn])

  // Auto-save edits to an existing program.
  useEffect(() => {
    if (!dirty || !currentId) return
    const timer = window.setTimeout(() => {
      void persist({ id: currentId, name: name.trim() || 'Untitled', sql }).then(({ saved }) => {
        setDirty(false)
        setPrograms((list) => [saved, ...list.filter((p) => p.id !== saved.id)])
      })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [dirty, sql, name, currentId, persist])

  const newProgram = () => {
    setCurrentId(null)
    setName('Untitled')
    setSql('SELECT * FROM employees;')
    setDirty(false)
    editorRef.current?.setValue('SELECT * FROM employees;')
  }

  const loadProgram = (program: SavedProgram) => {
    setCurrentId(program.id)
    setName(program.name)
    setSql(program.sql)
    setDirty(false)
    setStatus(`Opened "${program.name}"`)
    setSidebarOpen(false)
  }

  const handleDelete = async (program: SavedProgram) => {
    if (!window.confirm(`Delete "${program.name}"?`)) return
    setIsLoading(true)
    try {
      const removed = signedIn ? await deleteUserProgram(program.id) : false
      if (!removed) deleteProgram(program.id)
      if (currentId === program.id) newProgram()
      setStatus(`Deleted "${program.name}"`)
      await reloadPrograms(signedIn)
    } finally {
      setIsLoading(false)
    }
  }

  const handleRun = useCallback(async () => {
    const editor = editorRef.current
    const selection = editor?.getSelection()
    const selected = selection && !selection.isEmpty() ? editor?.getModel()?.getValueInRange(selection) : ''
    const toRun = selected && selected.trim() ? selected : sql
    setError(null)
    setStatus(selected ? 'Running selection...' : 'Running...')
    try {
      const result = await executeSql(toRun)
      setExec(result)
      setStatus(`Done in ${result.durationMs.toFixed(1)} ms`)
      await refreshSchema()
    } catch (e) {
      setExec(null)
      setError(e instanceof Error ? e.message : String(e))
      setStatus('Error')
    }
  }, [sql, refreshSchema])

  // Keep the latest handlers for Monaco's key bindings, which are registered once.
  const runRef = useRef(handleRun)
  const saveRef = useRef(handleSave)
  useEffect(() => {
    runRef.current = handleRun
    saveRef.current = handleSave
  }, [handleRun, handleSave])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key === 'Enter') {
        e.preventDefault()
        void runRef.current()
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveRef.current()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const handleEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => void runRef.current())
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void saveRef.current())
  }

  const importDb = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      await importDatabase(new Uint8Array(await file.arrayBuffer()))
      setExec(null)
      setError(null)
      setStatus(`Loaded ${file.name}`)
      await refreshSchema()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setStatus('Import failed')
    }
  }

  const exportDb = () => {
    const data = exportDatabase()
    if (!data) return
    const blob = new Blob([data.slice().buffer], { type: 'application/vnd.sqlite3' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'database.sqlite'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleReset = async () => {
    if (!window.confirm('Reset the database to the sample data? Your tables and rows will be lost.')) return
    await resetDatabase()
    setExec(null)
    setError(null)
    setStatus('Database reset to sample data')
    await refreshSchema()
  }

  const insertTableQuery = (table: string) => {
    const query = `SELECT * FROM ${quoteIdentifier(table)} LIMIT 100;`
    setSql(query)
    editorRef.current?.setValue(query)
    setDirty(Boolean(currentId))
    setSidebarOpen(false)
  }

  const handleSignOut = async () => {
    await getSupabase()?.auth.signOut()
    newProgram()
    setStatus('Signed out')
  }

  const handleNameSubmit = async (enteredName: string) => {
    setUserName(enteredName)
    if (userEmail) localStorage.setItem(`userName_${userEmail}`, enteredName)
    setShowNameModal(false)
    try {
      await getSupabase()?.auth.updateUser({ data: { name: enteredName } })
    } catch (e) {
      console.error('Could not save name to account', e)
    }
  }

  const sendChat = async () => {
    const text = chatInput.trim()
    if (!text || aiThinking) return
    const next: ChatMessage[] = [...chatMessages, { role: 'user', text }]
    setChatMessages(next)
    setChatInput('')
    setAiThinking(true)
    try {
      const { chat } = await import('./ai')
      const reply = await chat(next, describeSchema(schema))
      setChatMessages([...next, { role: 'model', text: reply }])
    } catch (e) {
      if (e instanceof MissingApiKeyError) setHasApiKey(false)
      setChatMessages([...next, { role: 'model', text: e instanceof Error ? e.message : String(e) }])
    } finally {
      setAiThinking(false)
    }
  }

  const saveAiSettings = () => {
    setAiApiKey(apiKeyDraft)
    setAiModel(modelDraft)
    setApiKeyDraft('')
    setHasApiKey(getAiApiKey() !== null)
  }

  const applyCode = (code: string) => {
    setSql(code)
    editorRef.current?.setValue(code)
    setDirty(Boolean(currentId))
  }

  if (showAuth && isCloudConfigured && !signedIn) {
    return (
      <div className="auth-wrapper">
        <button type="button" className="back-to-editor" onClick={() => setShowAuth(false)}>
          ← Back to the editor
        </button>
        <AuthGate onClose={() => setShowAuth(false)} />
      </div>
    )
  }

  return (
    <div className="app">
      <aside className={`sidebar ${sidebarOpen && !chatOpen ? 'open' : ''}`} aria-label="Saved queries and schema">
        <div className="sidebar-header">
          <h2>Saved queries</h2>
          <button type="button" onClick={newProgram}>
            New
          </button>
        </div>
        {programs.length === 0 ? (
          <p className="sidebar-empty">Press Ctrl/Cmd + S to save the current query.</p>
        ) : (
          <ul className="program-list">
            {programs.map((p) => (
              <li key={p.id} className={currentId === p.id ? 'active' : ''}>
                <button type="button" className="program-item" onClick={() => loadProgram(p)}>
                  <span className="program-name">{p.name}</span>
                  <span className="program-preview">{p.sql.split('\n')[0]?.slice(0, 60)}</span>
                  <span className="program-updated">{new Date(p.updatedAt).toLocaleString()}</span>
                </button>
                <button
                  type="button"
                  className="delete-program-btn"
                  onClick={() => handleDelete(p)}
                  title={`Delete ${p.name}`}
                  aria-label={`Delete ${p.name}`}
                >
                  🗑️
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="sidebar-header schema-header">
          <h2>Tables</h2>
        </div>
        <ul className="schema-list">
          {schema.map((t) => (
            <li key={t.name}>
              <button type="button" className="schema-table" onClick={() => insertTableQuery(t.name)} title="Query this table">
                {t.name}
              </button>
              <ul>
                {t.columns.map((c) => (
                  <li key={c.name} className="schema-column">
                    {c.pk ? '🔑 ' : ''}
                    {c.name} <span className="schema-type">{c.type}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {engineReady && schema.length === 0 && <li className="sidebar-empty">No tables yet. Try CREATE TABLE.</li>}
        </ul>

        <p className="sidebar-footer">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            ⭐ SQLeditor_ on GitHub
          </a>
        </p>
      </aside>

      <main className="main">
        <div className="toolbar">
          <button type="button" onClick={() => setSidebarOpen((v) => !v)} aria-label="Toggle sidebar">
            ☰
          </button>
          <input
            className="title"
            value={name}
            aria-label="Query name"
            onChange={(e) => {
              setName(e.target.value)
              setDirty(Boolean(currentId))
            }}
            placeholder="Query name"
          />
          <div className="spacer" />
          <div className="status" role="status" title="Status">
            {status}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".sqlite,.db,.sqlite3,application/vnd.sqlite3,application/x-sqlite3,application/octet-stream"
            onChange={importDb}
          />
          <button type="button" title="Open a .sqlite file" onClick={() => fileInputRef.current?.click()}>
            📂
          </button>
          <button type="button" title="Download the database (.sqlite)" onClick={exportDb} disabled={!engineReady}>
            ⭳
          </button>
          <button type="button" title="Save (Ctrl/Cmd+S)" onClick={handleSave} disabled={isLoading}>
            💾
          </button>
          <button type="button" title="Reset to sample data" onClick={handleReset} disabled={!engineReady}>
            ⟳
          </button>
          <button type="button" className="run" title="Run (Ctrl/Cmd+Enter)" onClick={handleRun} disabled={!engineReady}>
            ▶ Run
          </button>
          <button type="button" className="ai-toggle" onClick={() => setChatOpen((v) => !v)}>
            {chatOpen ? 'Hide assistant' : '✨ AI assistant'}
          </button>
          {isCloudConfigured &&
            (signedIn ? (
              <div className="user-profile">
                <span className="user-name-display">{userName || userEmail}</span>
                <button type="button" className="sign-out" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>
            ) : (
              <button type="button" className="sign-in" onClick={() => setShowAuth(true)}>
                Sign in to sync
              </button>
            ))}
        </div>
        <div className="editor">
          <Editor
            height="40vh"
            defaultLanguage="sql"
            theme="vs-dark"
            value={sql}
            onChange={(v) => {
              setSql(v || '')
              setDirty(Boolean(currentId))
            }}
            onMount={handleEditorMount}
            options={{ fontSize: 14, minimap: { enabled: false }, wordWrap: 'on', automaticLayout: true }}
          />
        </div>
        <div className="results-wrap">
          <ResultView exec={exec} error={error} />
        </div>
      </main>

      {chatOpen && (
        <aside className="chat-panel open" aria-label="AI assistant">
          <div className="chat-header">
            <span>Assistant</span>
            <div className="chat-actions">
              {hasApiKey && (
                <button type="button" onClick={() => setHasApiKey(false)}>
                  Settings
                </button>
              )}
              <button type="button" onClick={() => setChatOpen(false)}>
                Hide
              </button>
            </div>
          </div>
          {!hasApiKey ? (
            <form
              className="ai-settings"
              onSubmit={(e) => {
                e.preventDefault()
                saveAiSettings()
              }}
            >
              <p>
                The assistant uses Google's Gemini API with your own free key. It is stored only in this browser and sent
                only to Google.
              </p>
              <p>
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
                  Get a free API key →
                </a>
              </p>
              <label>
                API key
                <input
                  type="password"
                  autoComplete="off"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder={getAiApiKey() ? 'Saved. Paste a new key to replace it' : 'Paste your key'}
                />
              </label>
              <label>
                Model
                <input value={modelDraft} onChange={(e) => setModelDraft(e.target.value)} placeholder={DEFAULT_MODEL} />
              </label>
              <div className="ai-settings-actions">
                <button type="submit" disabled={!apiKeyDraft.trim() && !getAiApiKey()}>
                  Save
                </button>
                {getAiApiKey() && (
                  <button
                    type="button"
                    onClick={() => {
                      setAiApiKey('')
                      setApiKeyDraft('')
                    }}
                  >
                    Remove key
                  </button>
                )}
              </div>
            </form>
          ) : (
            <>
              <div className="chat-body">
                {chatMessages.map((m, i) => {
                  const code = m.role === 'model' ? firstCodeBlock(m.text) : null
                  return (
                    <div key={i} className={`bubble ${m.role}`}>
                      {m.role === 'model' ? (
                        <div className="ai-response">
                          <div dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />
                          {code && (
                            <button type="button" className="apply-code-btn" onClick={() => applyCode(code)}>
                              Apply code to editor
                            </button>
                          )}
                        </div>
                      ) : (
                        m.text
                      )}
                    </div>
                  )
                })}
                {aiThinking && <div className="bubble model thinking">Thinking...</div>}
              </div>
              <form
                className="chat-input"
                onSubmit={(e) => {
                  e.preventDefault()
                  void sendChat()
                }}
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about SQL..."
                  aria-label="Message the assistant"
                />
                <button type="submit" disabled={aiThinking} aria-label="Send">
                  ➤
                </button>
              </form>
            </>
          )}
        </aside>
      )}
      {sidebarOpen && <div className="backdrop" onClick={() => setSidebarOpen(false)} />}

      <NameEntryModal
        isOpen={showNameModal}
        onClose={() => setShowNameModal(false)}
        onSubmit={handleNameSubmit}
        userEmail={userEmail || ''}
      />
    </div>
  )
}

export default App
