// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

// Monaco loads from a CDN and needs a real browser; a textarea stands in for it here.
vi.mock('@monaco-editor/react', () => ({
  Editor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="SQL editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

import App from '../src/App'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('App without any cloud configuration', () => {
  it('opens straight into the editor, with no sign-in wall', async () => {
    render(<App />)
    expect(screen.getByLabelText('SQL editor')).toBeInTheDocument()
    expect(screen.queryByText(/Sign in to sync/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /Run/ })).toBeEnabled())
  })

  it('runs a query and shows the results table', async () => {
    render(<App />)
    const run = screen.getByRole('button', { name: /Run/ })
    await waitFor(() => expect(run).toBeEnabled())
    fireEvent.change(screen.getByLabelText('SQL editor'), {
      target: { value: 'SELECT name FROM employees ORDER BY salary DESC LIMIT 2' },
    })
    fireEvent.click(run)
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Frank Wilson')).toBeInTheDocument()
    expect(within(table).getByText('Alice Johnson')).toBeInTheDocument()
  })

  it('shows SQLite errors', async () => {
    render(<App />)
    const run = screen.getByRole('button', { name: /Run/ })
    await waitFor(() => expect(run).toBeEnabled())
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'SELECT * FROM missing' } })
    fireEvent.click(run)
    expect(await screen.findByRole('alert')).toHaveTextContent('no such table: missing')
  })

  it('lists tables in the schema panel, including new ones', async () => {
    render(<App />)
    expect(await screen.findByRole('button', { name: 'employees' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'CREATE TABLE pets (id INTEGER PRIMARY KEY, name TEXT)' } })
    fireEvent.click(screen.getByRole('button', { name: /Run/ }))
    expect(await screen.findByRole('button', { name: 'pets' })).toBeInTheDocument()
  })

  it('saves queries on this device', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByRole('button', { name: /Run/ })).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Query name'), { target: { value: 'Top earners' } })
    fireEvent.click(screen.getByTitle(/^Save/))
    expect(await screen.findByText('Saved on this device')).toBeInTheDocument()
    expect(screen.getByText('Top earners')).toBeInTheDocument()
  })

  it('asks for a Gemini key before the assistant can be used', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /AI assistant/ }))
    expect(screen.getByLabelText('API key')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('link', { name: /Get a free API key/ })).toHaveAttribute('href', 'https://aistudio.google.com/apikey')
  })
})
