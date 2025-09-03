const API_KEY_STORAGE = 'ai_api_key_v1'
const DEFAULT_API_KEY = 'AIzaSyBxoutyzh5d9HgsoTRvTXomv2jNFYBkOpo'

export function getAiApiKey(): string | null {
  return localStorage.getItem(API_KEY_STORAGE) || DEFAULT_API_KEY
}

export function setAiApiKey(key: string): void {
  localStorage.setItem(API_KEY_STORAGE, key)
}

export type AiGenerateOptions = {
  prompt: string
  schemaHint?: string
}

function extractSql(text: string): string {
  // Try to find ```sql ... ``` block
  const codeFence = text.match(/```sql[\s\S]*?```/i)
  if (codeFence) {
    return codeFence[0].replace(/```sql/i, '').replace(/```$/, '').trim()
  }
  // Fallback: first fenced block
  const anyFence = text.match(/```[\s\S]*?```/)
  if (anyFence) return anyFence[0].replace(/```/g, '').trim()
  return text.trim()
}

export async function generateSql(options: AiGenerateOptions): Promise<string> {
  const apiKey = getAiApiKey()
  if (!apiKey) throw new Error('Missing AI API key')

  const system = `You are an expert SQL generator for SQLite. \n` +
    `Return ONLY executable SQL statements compatible with SQLite. \n` +
    `No explanations. If multiple statements, separate with semicolons.`

  const user = `Task: ${options.prompt}\n` +
    (options.schemaHint ? `\nSchema hint:\n${options.schemaHint}` : '')

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        { role: 'user', parts: [{ text: system + '\n\n' + user }] }
      ],
      generationConfig: { temperature: 0.2, maxOutputTokens: 512 }
    })
  })

  if (!res.ok) {
    const msg = await res.text()
    throw new Error(`AI request failed: ${res.status} ${msg}`)
  }
  const data = await res.json()
  const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  if (!text) throw new Error('Empty AI response')
  return extractSql(text)
}

export async function generateSqlWithTyping(options: AiGenerateOptions, onChunk: (text: string) => void): Promise<void> {
  const full = await generateSql(options)
  // Simulate typing effect
  const tokens = full.split(/(\s+)/)
  let buffer = ''
  for (const t of tokens) {
    buffer += t
    onChunk(buffer)
    await new Promise((r) => setTimeout(r, Math.min(40 + Math.random()*40, 90)))
  }
}

export type ChatMessage = { role: 'user' | 'model'; text: string }

export async function chat(messages: ChatMessage[]): Promise<string> {
  const apiKey = getAiApiKey()
  if (!apiKey) throw new Error('Missing AI API key')
  const contents = messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }))
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents, generationConfig: { temperature: 0.3, maxOutputTokens: 512 } })
  })
  if (!res.ok) throw new Error(`AI chat failed: ${res.status} ${await res.text()}`)
  const data = await res.json()
  const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  return text.trim()
}


