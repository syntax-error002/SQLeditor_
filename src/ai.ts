/**
 * Optional AI assistant powered by Google's Gemini API.
 *
 * Each user brings their own API key (free from Google AI Studio). The key is
 * kept in this browser's localStorage and sent only to Google's API.
 */
const API_KEY_STORAGE = 'ai_api_key_v1';
const MODEL_STORAGE = 'ai_model_v1';
export const DEFAULT_MODEL = 'gemini-2.5-flash';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export type ChatMessage = { role: 'user' | 'model'; text: string };

export function getAiApiKey(): string | null {
  const key = localStorage.getItem(API_KEY_STORAGE)?.trim();
  return key ? key : null;
}

export function setAiApiKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) localStorage.setItem(API_KEY_STORAGE, trimmed);
  else localStorage.removeItem(API_KEY_STORAGE);
}

export function getAiModel(): string {
  return localStorage.getItem(MODEL_STORAGE)?.trim() || DEFAULT_MODEL;
}

export function setAiModel(model: string): void {
  const trimmed = model.trim();
  if (trimmed && trimmed !== DEFAULT_MODEL) localStorage.setItem(MODEL_STORAGE, trimmed);
  else localStorage.removeItem(MODEL_STORAGE);
}

/** Pull SQL out of a model reply: a ```sql block, any fenced block, or the whole text. */
export function extractSql(text: string): string {
  const sqlFence = text.match(/```sql\s*\n?([\s\S]*?)```/i);
  if (sqlFence) return sqlFence[1].trim();
  const anyFence = text.match(/```[a-z0-9_-]*\s*\n?([\s\S]*?)```/i);
  if (anyFence) return anyFence[1].trim();
  return text.trim();
}

export function systemPrompt(schema: string): string {
  return [
    'You are a friendly SQL tutor inside a browser SQL playground that runs SQLite.',
    'Answer clearly and briefly. When you write SQL, it must run on SQLite, and put it in a ```sql code block.',
    schema ? `The current database schema is:\n${schema}` : 'The database is currently empty.',
  ].join('\n');
}

/** Build the Gemini request body. Gemini conversations must start with a user turn. */
export function buildChatRequest(messages: ChatMessage[], schema: string) {
  const firstUser = messages.findIndex((m) => m.role === 'user');
  const turns = firstUser === -1 ? [] : messages.slice(firstUser);
  return {
    systemInstruction: { parts: [{ text: systemPrompt(schema) }] },
    contents: turns.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
    generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
  };
}

export class MissingApiKeyError extends Error {
  constructor() {
    super('Add your Gemini API key to use the assistant.');
    this.name = 'MissingApiKeyError';
  }
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  error?: { message?: string };
};

export async function chat(messages: ChatMessage[], schema = '', fetchImpl: typeof fetch = fetch): Promise<string> {
  const apiKey = getAiApiKey();
  if (!apiKey) throw new MissingApiKeyError();

  const res = await fetchImpl(`${API_BASE}/${encodeURIComponent(getAiModel())}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(buildChatRequest(messages, schema)),
  });

  let data: GeminiResponse = {};
  try {
    data = (await res.json()) as GeminiResponse;
  } catch {
    // fall through to the status check below
  }
  if (!res.ok) {
    throw new Error(`AI request failed (${res.status}): ${data.error?.message ?? res.statusText}`);
  }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) throw new Error('The assistant returned an empty answer. Try rephrasing.');
  return text.trim();
}
