import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { extractJson } from '../server/geminiClient.mjs'

const root = path.resolve(process.cwd())

describe('Security invariants', () => {
  it('removes demo expiry and enforces default-deny in firestore.rules', () => {
    const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8')
    expect(rules).not.toContain('isDemoPeriod')
    expect(rules).toContain('allow read, write: if false;')
    expect(rules).toContain("request.resource.data.role in ['citizen', 'volunteer']")
  })

  it('contains no VITE_GEMINI_API_KEY in frontend code or deployment templates', () => {
    const filesToCheck = ['src/gemini.js', 'src/firebase.js', 'Dockerfile', 'cloudbuild.yaml', '.env.example']
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(content, `${rel} should not reference VITE_GEMINI_API_KEY`).not.toContain('VITE_GEMINI_API_KEY')
    }
  })

  it('extracts valid JSON cleanly from fenced AI responses and rejects malformed payloads', () => {
    expect(extractJson('```json\n{"urgencyScore": 72}\n```')).toEqual({ urgencyScore: 72 })
    expect(() => extractJson('not json at all')).toThrow()
  })
})
