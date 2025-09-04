import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { Editor } from '@monaco-editor/react'
import { executeSql, exportDatabase, importDatabase, initEngine, isEngineLoaded, warmUpDatabase, resetDatabase } from './db'
import type { ExecutionInfo } from './db'
import { deleteProgram, getProgram, listPrograms, saveProgram } from './storage'
import type { SavedProgram } from './storage'
import { supabase } from './supabase'
import AuthGate from './AuthGate'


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
  const editorRef = useRef<any>(null)
  const autoSaveTimer = useRef<number | null>(null)
  const [chatOpen, setChatOpen] = useState<boolean>(false)
  const [aiThinking, setAiThinking] = useState<boolean>(false)
  const [chatInput, setChatInput] = useState<string>('How to join employees with departments?')
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'model'; text: string }[]>([
    { role: 'model', text: 'Hello! Ask me anything about SQL. I can generate queries and explain results.' }
  ])
  
  // Authentication state
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false)
  // Authentication dialog state is managed internally by AuthGate component

  useEffect(() => {
    setPrograms(listPrograms())
    setStatus('Loading SQLite engine...')
    initEngine().then(() => warmUpDatabase()).then(() => setStatus('Idle')).catch((e) => {
      console.error('Failed to init SQL.js', e)
      setStatus('Error loading engine')
    })
    
    // Set up Supabase auth listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setUserEmail(session.user?.email || null)
        setIsAuthenticated(true)
        // Reload programs when user authenticates
        setPrograms(listPrograms())
      } else {
        setUserEmail(null)
        setIsAuthenticated(false)
      }
    })
    
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setUserEmail(session.user?.email || null)
        setIsAuthenticated(true)
      }
    })
    
    return () => {
      subscription.unsubscribe()
    }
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
    editorRef.current = editor
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      handleRun()
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      handleSave()
    })
  }, [handleRun, handleSave])

  const handleSignOut = async () => {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      setIsAuthenticated(false)
      setUserEmail(null)
      // Reset application state
      setCurrentId(null)
      setName('Untitled')
      setSql('SELECT * FROM employees;')
      console.log('User signed out successfully')
    } catch (error: any) {
      console.error('Error signing out:', error.message)
    }
  }

  return (
    <div className="app">
      {!isAuthenticated ? (
        <AuthGate onClose={() => {
          // Check if authentication was successful
          supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
              setUserEmail(session.user?.email || null)
              setIsAuthenticated(true)
            }
          })
        }} />
      ) : (
        // Main app content when authenticated
        // authOpen state is used to control the visibility of the auth dialog
      <>
      <aside className={`sidebar ${sidebarOpen && !chatOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <h2>Programs</h2>
          <button onClick={() => { setCurrentId(null); setName('Untitled'); setSql('SELECT * FROM employees;') }}>New</button>
        </div>
        <ul className="program-list">
          {programs.map((p) => (
            <li key={p.id} className={currentId === p.id ? 'active' : ''} onClick={() => loadProgram(p.id)}>
              <div className="program-item">
                <div className="program-name">{p.name}</div>
                <div className="program-preview">{preview(p.sql)}</div>
                <div className="program-updated">{new Date(p.updatedAt).toLocaleString()}</div>
              </div>
              <button 
                className="delete-program-btn" 
                onClick={(e) => {
                  e.stopPropagation()
                  handleDelete()
                }}
                disabled={currentId !== p.id}
                title="Delete this program"
              >
                🗑️
              </button>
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
          <button type="button" title="Export" onClick={exportDb}>⭳</button>
          <button type="button" title="Save" onClick={handleSave}>💾</button>
          <button type="button" title="Reset" onClick={async () => { setStatus('Resetting DB...'); await resetDatabase(); setStatus('Idle') }}>⟳</button>
          <button type="button" className="run" title="Run (Ctrl+Enter)" onClick={handleRun} disabled={!isEngineLoaded()}>▶</button>
          <button type="button" className="ai-toggle" onClick={() => setChatOpen((v) => !v)}>
            {chatOpen ? '🤖 Hide AI' : '✨ AI Assistant'}
          </button>
          <div className="user-profile">
            <span className="user-email">{userEmail}</span>
            <button type="button" className="sign-out" onClick={handleSignOut}>Sign Out</button>
          </div>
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
      {chatOpen && (
        <aside className="chat-panel open">
          <div className="chat-header"><span>Assistant</span><div className="chat-actions"><button type="button" onClick={() => setChatOpen(false)}>Hide</button></div></div>
          <div className="chat-body">
            {chatMessages.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.role === 'model' ? (
                  <div className="ai-response">
                    <div dangerouslySetInnerHTML={{
                      __html: m.text
                        .replace(/^# (.*$)/gim, '<h1>$1</h1>')
                        .replace(/^## (.*$)/gim, '<h2>$1</h2>')
                        .replace(/^### (.*$)/gim, '<h3>$1</h3>')
                        .replace(/```(\w+)?\n?([\s\S]*?)```/g, '<pre class="code-block"><code class="language-$1">$2</code></pre>')
                        .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
                        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                        .replace(/\*(.*?)\*/g, '<em>$1</em>')
                        .replace(/\n\n/g, '</p><p>')
                        .replace(/^(?!<[h1-3]|<pre|<code)/gm, '<p>')
                        .replace(/(?<!>)$/gm, '</p>')
                    }} />
                    {m.text.includes('```') && (
                      <button 
                        className="apply-code-btn" 
                        onClick={() => {
                          const codeMatch = m.text.match(/```(\w+)?\n?([\s\S]*?)```/)
                          if (codeMatch) {
                            const code = codeMatch[2].trim()
                            setSql(code)
                            if (editorRef.current) {
                              editorRef.current.setValue(code)
                            }
                            setDirty(true)
                          }
                        }}
                      >
                        Apply Code to Editor
                      </button>
                    )}
                  </div>
                ) : (
                  m.text
                )}
              </div>
            ))}
            {aiThinking && <div className="bubble model thinking">Thinking...</div>}
          </div>
          <div className="chat-input">
            <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Send message..." />
            <button type="button" onClick={async () => {
              if (!chatInput.trim()) return
              const next = [...chatMessages, { role: 'user' as const, text: chatInput }]
              setChatMessages(next)
              setChatInput('')
              setAiThinking(true)
              try {
                const { chat } = await import('./ai')
                const reply = await chat(next)
                setChatMessages([...next, { role: 'model', text: reply }])
              } catch (e: any) {
                setChatMessages([...next, { role: 'model', text: e?.message || String(e) }])
              } finally {
                setAiThinking(false)
              }
            }}>➤</button>
          </div>
        </aside>
      )}
      {sidebarOpen && <div className="backdrop" onClick={() => setSidebarOpen(false)} />}
      </>
      )}
    </div>
  )
}

export default App
