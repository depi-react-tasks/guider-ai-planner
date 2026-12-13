// The planner API: two endpoints, no dependencies, Node 18 or newer.
//
//   POST /api/plan       { answers }              -> { plan, source }
//   POST /api/plan/edit  { plan, instruction }    -> { plan, reply, source }
//   GET  /api/health                              -> { ok, ai, model }
//
// The Gemini key lives in server/.env and never reaches the browser. With no
// key, or when the model errors or returns something unusable, the same
// answers go through the offline engine, so the flow always completes.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SYSTEM, EDIT_SYSTEM, validPlan, normalise } from './planner-prompt.js'
import { buildPlan, editPlan } from '../src/lib/planner/engine.js'

const here = path.dirname(fileURLToPath(import.meta.url))
try {
  const env = fs.readFileSync(path.join(here, '.env'), 'utf8')
  env.split('\n').forEach((line) => {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2]
  })
} catch {
  /* no .env: offline only */
}

const PORT = process.env.PORT || 4100
const KEY = process.env.GEMINI_API_KEY || ''
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const BASE = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com'

const hits = {}
const tooMany = (ip) => {
  const now = Date.now()
  hits[ip] = (hits[ip] || []).filter((t) => now - t < 60000)
  hits[ip].push(now)
  return hits[ip].length > 12
}

async function ask(system, payload) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
    generationConfig: { temperature: 0.6, maxOutputTokens: 3000, responseMimeType: 'application/json' },
  }
  let res = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      res = await fetch(`${BASE}/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      })
      if (res.ok) break
      console.log(`model answered ${res.status} (attempt ${attempt})`)
    } catch (error) {
      console.log(`model call failed: ${error.message} (attempt ${attempt})`)
      res = null
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 800))
  }
  if (!res || !res.ok) throw new Error('model unavailable')
  const data = await res.json()
  const text = ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || []).map((part) => part.text || '').join('')
  return JSON.parse(text)
}

const send = (res, code, body) => {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  })
  res.end(JSON.stringify(body))
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 200000) req.destroy()
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'))
      } catch (error) {
        reject(error)
      }
    })
  })

http
  .createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204, {})
    if (req.method === 'GET' && req.url === '/api/health') return send(res, 200, { ok: true, ai: Boolean(KEY), model: MODEL })

    if (req.method === 'POST' && (req.url === '/api/plan' || req.url === '/api/plan/edit')) {
      if (tooMany(req.socket.remoteAddress)) return send(res, 429, { error: 'too many requests' })
      let body
      try {
        body = await readBody(req)
      } catch {
        return send(res, 400, { error: 'bad request' })
      }
      const editing = req.url.endsWith('/edit')
      if (editing && !validPlan(body.plan)) return send(res, 400, { error: 'that is not a plan' })
      const answers = editing ? (body.plan && body.plan.answers) || {} : body.answers || {}
      let offline
      try {
        offline = editing ? editPlan(body.plan, body.instruction) : { plan: buildPlan(answers) }
      } catch (error) {
        console.log('offline planner failed:', error.message)
        return send(res, 400, { error: 'cannot build a plan from those answers' })
      }

      if (!KEY) return send(res, 200, { ...offline, source: 'offline', reason: 'no key' })
      try {
        const raw = editing ? await ask(EDIT_SYSTEM, { plan: body.plan, instruction: body.instruction }) : await ask(SYSTEM, answers)
        const candidate = editing && raw.plan ? raw.plan : raw
        if (!validPlan(candidate)) throw new Error('model returned an unusable plan')
        const plan = normalise(candidate)
        plan.answers = answers
        plan.source = 'ai'
        // the model is not asked for images or dates; keep the ones we can know
        plan.days = plan.days.map((day, index) => ({ ...day, date: (offline.plan.days[index] || {}).date || day.date }))
        plan.places = plan.places.map((place, index) => ({ ...place, img: place.img || (offline.plan.places[index] || {}).img || 'img/place-giza-v2.jpg' }))
        if (!plan.places.some((place) => place.gem)) plan.places[0].gem = true
        return send(res, 200, { plan, reply: raw.reply || 'Updated.', source: 'ai' })
      } catch (error) {
        console.log('planner fell back:', error.message)
        return send(res, 200, { ...offline, source: 'offline', reason: error.message })
      }
    }

    send(res, 404, { error: 'not found' })
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(`Guider planner API on http://localhost:${PORT}`)
    console.log(KEY ? `AI is ON (${MODEL})` : 'No GEMINI_API_KEY: offline planner only')
  })
