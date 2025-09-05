import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { Editor } from '@monaco-editor/react'
import { executeSql, exportDatabase, importDatabase, initEngine, isEngineLoaded, warmUpDatabase, resetDatabase } from './db'
import type { ExecutionInfo } from './db'
import { deleteProgram, getProgram, listPrograms, saveProgram } from './storage'
import type { SavedProgram } from './storage'
import { supabase } from './supabase'
import { fetchUserPrograms, fetchProgramById, saveUserProgram, deleteUserProgram } from './supabasePrograms'
import AuthGate from './AuthGate'
import NameEntryModal from './NameEntryModal'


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
  
  // User name state
  const [userName, setUserName] = useState<string>('')
  const [showNameModal, setShowNameModal] = useState<boolean>(false)
  
  // Loading state
  const [isLoading, setIsLoading] = useState<boolean>(false)
  // Authentication dialog state is managed internally by AuthGate component

  useEffect(() => {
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
        // Check if this is a first-time user
        const storedName = localStorage.getItem(`userName_${session.user?.email}`)
        if (!storedName) {
          setShowNameModal(true)
        } else {
          setUserName(storedName)
        }
        // Reload programs when user authenticates
        loadUserPrograms()
      } else {
        setUserEmail(null)
        setIsAuthenticated(false)
        setUserName('')
        setShowNameModal(false)
        // Clear programs when user logs out
        setPrograms([])
      }
    })
    
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setUserEmail(session.user?.email || null)
        setIsAuthenticated(true)
        // Check if this is a first-time user
        const storedName = localStorage.getItem(`userName_${session.user?.email}`)
        if (!storedName) {
          setShowNameModal(true)
        } else {
          setUserName(storedName)
        }
        // Load programs if user is authenticated
        loadUserPrograms()
      }
    })
    
    return () => {
      subscription.unsubscribe()
    }
  }, [])
  
  // Load user programs from Supabase with fallback to local storage
  const loadUserPrograms = async () => {
    try {
      setIsLoading(true)
      const userPrograms = await fetchUserPrograms()
      
      if (userPrograms && userPrograms.length > 0) {
        setPrograms(userPrograms)
        setStatus('Programs loaded from Supabase')
      } else {
        // Fall back to local storage if no programs in Supabase
        const localPrograms = listPrograms()
        setPrograms(localPrograms)
        if (localPrograms.length > 0) {
          setStatus('Programs loaded from local storage')
        } else {
          setStatus('No saved programs found')
        }
      }
    } catch (error) {
      console.error('Error loading programs:', error)
      // Fall back to local storage on error
      const localPrograms = listPrograms()
      setPrograms(localPrograms)
      setStatus('Using local storage (Supabase unavailable)')
    } finally {
      setIsLoading(false)
    }
  }

  const preview = (text: string) => text.split('\n')[0]?.slice(0, 60) || ''

  const loadProgram = useCallback(async (id: string) => {
    try {
      setIsLoading(true)
      setStatus('Loading program...')
      
      // First try to load from Supabase
      const p = await fetchProgramById(id)
      
      if (p) {
        // Program found in Supabase
        setCurrentId(p.id)
        setName(p.name)
        setSql(p.sql)
        setDirty(false)
        setStatus('Program loaded from Supabase')
      } else {
        // If not found in Supabase, try local storage
        const localProgram = getProgram(id)
        if (localProgram) {
          setCurrentId(localProgram.id)
          setName(localProgram.name)
          setSql(localProgram.sql)
          setDirty(false)
          setStatus('Program loaded from local storage')
        } else {
          setStatus('Program not found')
        }
      }
    } catch (error) {
      console.error('Error loading program:', error)
      
      // Try local storage on error
      const localProgram = getProgram(id)
      if (localProgram) {
        setCurrentId(localProgram.id)
        setName(localProgram.name)
        setSql(localProgram.sql)
        setDirty(false)
        setStatus('Program loaded from local storage (Supabase error)')
      } else {
        setStatus('Error loading program')
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  const handleSave = useCallback(async () => {
    try {
      console.log('[SQL Editor] Save clicked')
      setStatus('Saving...')
      setIsLoading(true)
      const saved = await saveUserProgram({ id: currentId ?? undefined, name: name.trim() || 'Untitled', sql })
      if (saved) {
        setCurrentId(saved.id)
        await loadUserPrograms()
        setDirty(false)
        setStatus('Saved')
      } else {
        // Fall back to local storage if Supabase fails
        const localProgram = saveProgram({
          id: currentId ?? undefined,
          name: name.trim() || 'Untitled',
          sql
        })
        setCurrentId(localProgram.id)
        const localPrograms = listPrograms()
        setPrograms(localPrograms)
        setDirty(false)
        setStatus('Saved locally')
      }
    } catch (error: any) {
      console.error('Error saving program:', error)
      // Fall back to local storage
      const localProgram = saveProgram({
        id: currentId ?? undefined,
        name: name.trim() || 'Untitled',
        sql
      })
      setCurrentId(localProgram.id)
      const localPrograms = listPrograms()
      setPrograms(localPrograms)
      setDirty(false)
      setStatus('Saved locally (Supabase error)')
    } finally {
      setIsLoading(false)
    }
  }, [currentId, name, sql])

  const handleDelete = useCallback(async () => {
    if (!currentId) return
    try {
      setStatus('Deleting...')
      setIsLoading(true)
      // Try to delete from Supabase
      const success = await deleteUserProgram(currentId)
      
      if (success) {
        await loadUserPrograms()
        setStatus('Deleted')
      } else {
        // Fall back to local storage if Supabase fails
        deleteProgram(currentId)
        const localPrograms = listPrograms()
        setPrograms(localPrograms)
        setStatus('Program deleted locally (Supabase unavailable)')
      }
      
      setCurrentId(null)
      setName('Untitled')
      setSql('SELECT * FROM employees;')
      setDirty(false)
    } catch (error) {
      console.error('Error deleting program:', error)
      // Fall back to local storage
      deleteProgram(currentId)
      const localPrograms = listPrograms()
      setPrograms(localPrograms)
      setStatus('Program deleted locally (Supabase error)')
    } finally {
      setIsLoading(false)
    }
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
    autoSaveTimer.current = window.setTimeout(async () => {
      try {
        const saved = await saveUserProgram({ id: currentId ?? undefined, name: name.trim() || 'Untitled', sql })
        if (saved) {
          setCurrentId(saved.id)
          await loadUserPrograms()
          setDirty(false)
        }
      } catch (error) {
        console.error('Error auto-saving program:', error)
      }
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

  const handleNameSubmit = async (enteredName: string) => {
    try {
      // Update user metadata in Supabase
      const { error } = await supabase.auth.updateUser({
        data: { name: enteredName }
      });
      
      if (error) throw error;
      
      // Update local state and storage
      setUserName(enteredName);
      localStorage.setItem(`userName_${userEmail}`, enteredName);
      setShowNameModal(false);
      console.log('User name updated successfully in Supabase');
    } catch (error: any) {
      console.error('Error updating user name in Supabase:', error.message);
      // Still update local state even if Supabase update fails
      setUserName(enteredName);
      localStorage.setItem(`userName_${userEmail}`, enteredName);
      setShowNameModal(false);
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
          <button type="button" title="Save" onClick={handleSave} disabled={isLoading}>💾</button>
          <button type="button" title="Reset" onClick={async () => { setStatus('Resetting DB...'); await resetDatabase(); setStatus('Idle') }}>⟳</button>
          <button type="button" className="run" title="Run (Ctrl+Enter)" onClick={handleRun} disabled={!isEngineLoaded()}>▶</button>
          <button type="button" className="ai-toggle" onClick={() => setChatOpen((v) => !v)}>
            {chatOpen ? '🤖 Hide AI' : '✨ AI Assistant'}
          </button>
          <div className="user-profile">
            <span className="user-name-display">{userName || 'No name'}</span>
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
      
      {/* Name Entry Modal for First-Time Users */}
      <NameEntryModal
        isOpen={showNameModal}
        onClose={() => setShowNameModal(false)}
        onSubmit={handleNameSubmit}
        userEmail={userEmail || ''}
      />
      </>
      )}
    </div>
  )
}

export default App
