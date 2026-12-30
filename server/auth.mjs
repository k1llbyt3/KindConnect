import crypto from 'node:crypto'

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
let cachedKeys = null
let keysExpiresAt = 0

function base64UrlToBuffer(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4)
  return Buffer.from(padded, 'base64')
}

function decodeJwtPart(part) {
  return JSON.parse(base64UrlToBuffer(part).toString('utf8'))
}

async function getGoogleJwks() {
  const now = Date.now()
  if (cachedKeys && now < keysExpiresAt) return cachedKeys

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(JWKS_URL, { signal: controller.signal })
    if (!res.ok) throw new Error(`JWKS fetch failed with HTTP ${res.status}`)
    const data = await res.json()
    const cacheControl = res.headers.get('cache-control') || ''
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/)
    const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000
    cachedKeys = new Map((data.keys || []).map(k => [k.kid, k]))
    keysExpiresAt = now + Math.max(maxAgeMs, 60_000)
    return cachedKeys
  } finally {
    clearTimeout(timeout)
  }
}

export async function verifyFirebaseIdToken(authHeader, options = {}) {
  const projectId = options.projectId || process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
  const useEmulator = Boolean(options.useEmulator ?? process.env.FIREBASE_AUTH_EMULATOR_HOST)

  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    const err = new Error('Missing or malformed Authorization header')
    err.status = 401
    throw err
  }

  const token = authHeader.slice(7).trim()
  const parts = token.split('.')
  if (parts.length !== 3) {
    const err = new Error('Invalid JWT format')
    err.status = 401
    throw err
  }

  let header
  let payload
  try {
    header = decodeJwtPart(parts[0])
    payload = decodeJwtPart(parts[1])
  } catch {
    const err = new Error('Malformed JWT encoding')
    err.status = 401
    throw err
  }

  const nowSec = Math.floor(Date.now() / 1000)
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    const err = new Error('Invalid token subject')
    err.status = 401
    throw err
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    const err = new Error('Token expired')
    err.status = 401
    throw err
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    const err = new Error('Invalid token issued-at time')
    err.status = 401
    throw err
  }

  if (projectId) {
    const expectedIss = `https://securetoken.google.com/${projectId}`
    if (payload.aud !== projectId || payload.iss !== expectedIss) {
      const err = new Error('Token audience or issuer mismatch')
      err.status = 401
      throw err
    }
  } else if (!useEmulator) {
    const err = new Error('Server misconfigured: FIREBASE_PROJECT_ID is required')
    err.status = 500
    throw err
  }

  if (useEmulator) {
    return {
      uid: payload.sub,
      email: payload.email || null,
      role: payload.role || null,
      emulator: true,
    }
  }

  if (header.alg !== 'RS256' || !header.kid) {
    const err = new Error('Unsupported token algorithm or missing key ID')
    err.status = 401
    throw err
  }

  const jwks = await getGoogleJwks()
  const jwk = jwks.get(header.kid)
  if (!jwk) {
    cachedKeys = null
    const err = new Error('Unknown token signing key')
    err.status = 401
    throw err
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' })
  const signingInput = `${parts[0]}.${parts[1]}`
  const signature = base64UrlToBuffer(parts[2])
  const valid = crypto.verify('RSA-SHA256', Buffer.from(signingInput), publicKey, signature)
  if (!valid) {
    const err = new Error('Invalid token signature')
    err.status = 401
    throw err
  }

  return {
    uid: payload.sub,
    email: payload.email || null,
    role: payload.role || null,
    emulator: false,
  }
}
