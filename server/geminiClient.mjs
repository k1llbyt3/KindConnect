import crypto from 'node:crypto'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504])
const DEFAULT_MODEL = 'gemini-2.0-flash'
const DEFAULT_TIMEOUT_MS = 12_000
const DEFAULT_MAX_RETRIES = 2
const CACHE_TTL_MS = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 200

const responseCache = new Map()

export function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY || ''
  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim()
  const timeoutMs = Math.min(Math.max(Number(process.env.GEMINI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 2000), 30_000)
  const maxRetries = Math.min(Math.max(Number(process.env.GEMINI_MAX_RETRIES) || DEFAULT_MAX_RETRIES, 0), 4)
  return { apiKey, model, timeoutMs, maxRetries, configured: Boolean(apiKey) }
}

export function extractJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Empty AI response text')
  }
  let clean = rawText.replace(/```json|```/gi, '').trim()
  const match = clean.match(/\{[\s\S]*\}|\[[\s\S]*\]/)
  if (match) clean = match[0]
  return JSON.parse(clean)
}

function makeCacheKey(operation, prompt, model) {
  return crypto.createHash('sha256').update(`${operation}:${model}:${prompt}`).digest('hex')
}

function getCached(key) {
  const entry = responseCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key)
    return null
  }
  return entry.value
}

function setCached(key, value, ttlMs = CACHE_TTL_MS) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value
    responseCache.delete(oldestKey)
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs })
}

export async function generateStructuredJson({
  operation,
  systemInstruction,
  prompt,
  temperature = 0.1,
  maxOutputTokens = 700,
  useCache = true,
  deadlineMs = 20_000,
}) {
  const { apiKey, model, timeoutMs, maxRetries, configured } = getGeminiConfig()
  if (!configured) {
    const err = new Error('GEMINI_API_KEY is not configured on the server')
    err.code = 'AI_NOT_CONFIGURED'
    throw err
  }

  const cacheKey = useCache ? makeCacheKey(operation, prompt, model) : null
  if (cacheKey) {
    const cached = getCached(cacheKey)
    if (cached !== null) {
      return { data: cached, model, cached: true }
    }
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const deadlineAt = Date.now() + deadlineMs
  let lastError = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const remainingMs = deadlineAt - Date.now()
    if (remainingMs <= 500) {
      const err = new Error('AI request deadline exceeded')
      err.code = 'AI_TIMEOUT'
      throw err
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, remainingMs))

    try {
      const body = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json',
        },
      }
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] }
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify(body),
      })
      clearTimeout(timer)

      if (res.ok) {
        const json = await res.json()
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text
        const parsed = extractJson(rawText)
        if (cacheKey) setCached(cacheKey, parsed)
        return { data: parsed, model, cached: false }
      }

      if (res.status === 429) {
        const err = new Error('AI quota exceeded')
        err.code = 'AI_QUOTA_EXCEEDED'
        err.status = 429
        lastError = err
      } else if (!TRANSIENT_STATUSES.has(res.status)) {
        const err = new Error(`AI provider returned HTTP ${res.status}`)
        err.code = 'AI_PROVIDER_ERROR'
        err.status = res.status
        throw err
      } else {
        const err = new Error(`AI transient HTTP ${res.status}`)
        err.code = 'AI_TRANSIENT_ERROR'
        err.status = res.status
        lastError = err
      }
    } catch (err) {
      clearTimeout(timer)
      if (err.code === 'AI_PROVIDER_ERROR') throw err
      if (err.name === 'AbortError') {
        const timeoutErr = new Error('AI request timed out')
        timeoutErr.code = 'AI_TIMEOUT'
        lastError = timeoutErr
      } else if (err instanceof SyntaxError) {
        const parseErr = new Error('AI returned malformed JSON')
        parseErr.code = 'AI_INVALID_RESPONSE'
        throw parseErr
      } else {
        lastError = err
      }
    }

    if (attempt < maxRetries) {
      const base = lastError?.code === 'AI_QUOTA_EXCEEDED' ? 1200 : 400
      const jitter = Math.floor(Math.random() * 250)
      const waitMs = Math.min(base * Math.pow(2, attempt) + jitter, Math.max(deadlineAt - Date.now() - 500, 0))
      if (waitMs > 0) await sleep(waitMs)
    }
  }

  throw lastError || new Error('AI request failed')
}
