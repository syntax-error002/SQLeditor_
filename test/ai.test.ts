// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_MODEL,
  MissingApiKeyError,
  buildChatRequest,
  chat,
  extractSql,
  getAiApiKey,
  getAiModel,
  setAiApiKey,
  setAiModel,
} from '../src/ai'

beforeEach(() => localStorage.clear())

describe('settings', () => {
  it('has no API key until the user adds one', () => {
    expect(getAiApiKey()).toBeNull()
    setAiApiKey('  abc  ')
    expect(getAiApiKey()).toBe('abc')
    setAiApiKey('')
    expect(getAiApiKey()).toBeNull()
  })

  it('defaults the model and lets the user override it', () => {
    expect(getAiModel()).toBe(DEFAULT_MODEL)
    setAiModel('gemini-custom')
    expect(getAiModel()).toBe('gemini-custom')
  })
})

describe('extractSql', () => {
  it('prefers a sql fence, then any fence, then the raw text', () => {
    expect(extractSql('Here:\n```sql\nSELECT 1;\n```')).toBe('SELECT 1;')
    expect(extractSql('```\nSELECT 2;\n```')).toBe('SELECT 2;')
    expect(extractSql('  SELECT 3;  ')).toBe('SELECT 3;')
  })
})

describe('buildChatRequest', () => {
  it('drops the greeting so the conversation starts with the user, and includes the schema', () => {
    const body = buildChatRequest(
      [
        { role: 'model', text: 'Hi!' },
        { role: 'user', text: 'Count employees' },
      ],
      'employees(id INTEGER)'
    )
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'Count employees' }] }])
    expect(body.systemInstruction.parts[0].text).toContain('employees(id INTEGER)')
    expect(body.systemInstruction.parts[0].text).toContain('SQLite')
  })
})

describe('chat', () => {
  it('refuses to call the API without a key', async () => {
    await expect(chat([{ role: 'user', text: 'hi' }])).rejects.toBeInstanceOf(MissingApiKeyError)
  })

  it('sends the key in a header, not the URL, and returns the text', async () => {
    setAiApiKey('secret-key')
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'SELECT 1;' }] } }] }), { status: 200 })
    )
    const reply = await chat([{ role: 'user', text: 'hi' }], '', fetchMock as unknown as typeof fetch)
    expect(reply).toBe('SELECT 1;')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).not.toContain('secret-key')
    expect(url).toContain(`${DEFAULT_MODEL}:generateContent`)
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('secret-key')
  })

  it('surfaces API error messages', async () => {
    setAiApiKey('k')
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 })
    )
    await expect(chat([{ role: 'user', text: 'hi' }], '', fetchMock as unknown as typeof fetch)).rejects.toThrow(
      /400.*API key not valid/
    )
  })
})
