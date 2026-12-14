// Talks to the planner service and falls back to the offline engine.
//
// The deployed page uses the same service as the chatbot, which has the model
// key in its environment. On the free tier it sleeps when nobody uses it, so
// the first request can take most of a minute: the caller is told to show a
// "waking" note after a few seconds, and the offline engine answers if the
// service stays asleep, is over its daily quota, or is unreachable.
import { buildPlan, editPlan, dayCount } from './engine.js'
import { PLACES } from './places.js'

const BASE = (import.meta.env.VITE_PLANNER_API || 'https://guider-chatbot.onrender.com').replace(/\/$/, '')
const KEY = 'guider_plan_v1'

// The service hands out a short-lived pass. It is fetched, never committed,
// and it is what separates a real visitor from a script on someone else's site.
let session = null

async function ensureSession() {
  if (session && session.expires > Date.now() + 5000) return session.token
  try {
    const res = await fetch(`${BASE}/api/plan/session`)
    if (!res.ok) return null
    session = await res.json()
    return session.token
  } catch {
    return null
  }
}

async function call(path, body, onWait, retry = true) {
  const controller = new AbortController()
  const stop = setTimeout(() => controller.abort(), 150000)
  const wake = setTimeout(() => onWait && onWait(), 6000)
  try {
    const token = await ensureSession()
    if (!token) return null
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Planner-Token': token },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if ((res.status === 401 || res.status === 403) && retry) {
      session = null
      clearTimeout(stop)
      clearTimeout(wake)
      return call(path, body, onWait, false)
    }
    if (res.status === 429) {
      const body = await res.json().catch(() => ({}))
      return { quota: body.reason !== 'session limit', capped: body.reason === 'session limit' }
    }
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(stop)
    clearTimeout(wake)
  }
}

// A model answer is used only if it has the bones of a plan, and it is then
// filled in with the things the page needs that the model was not asked for:
// the answers, the dates, the governorate of each day, and image fallbacks.
function fill(plan, answers = {}) {
  const govs = (answers.govs || []).length ? answers.govs : []
  const govNames = { cairo: 'Cairo', giza: 'Giza', luxor: 'Luxor', aswan: 'Aswan', redsea: 'Red Sea', sinai: 'South Sinai', matrouh: 'Matrouh', fayoum: 'Fayoum', alexandria: 'Alexandria', newvalley: 'New Valley', minya: 'Minya', sohag: 'Sohag', qena: 'Qena', beheira: 'Beheira' }
  const days = (plan.days || []).map((day, index) => {
    const named = govs.find((id) => String(day.title || '').toLowerCase().includes((govNames[id] || id).toLowerCase()))
    const gov = day.gov || named || govs[Math.min(govs.length - 1, Math.floor((index * govs.length) / Math.max(1, (plan.days || []).length)))] || ''
    return {
      n: Number(day.n) || index + 1,
      date: day.date || (answers.start ? new Date(new Date(`${answers.start}T00:00:00`).getTime() + index * 86400000).toLocaleDateString('en-CA') : ''),
      title: String(day.title || `Day ${index + 1}`),
      items: (day.items || []).map((item) => ({
        time: String(item.time || ''),
        title: String(item.title || ''),
        note: String(item.note || ''),
        kind: ['sight', 'gem', 'food', 'move', 'rest'].includes(item.kind) ? item.kind : 'sight',
        gem: Boolean(item.gem) || item.kind === 'gem',
        gov,
      })),
    }
  })
  // One set of places drives the whole page. Whatever the schedule visits is
  // what gets a card, and a place the model listed but never scheduled is
  // dropped, so the route, the cards and the count cannot drift apart.
  const norm = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
  const poolMatch = (name) => {
    const wanted = norm(name)
    if (!wanted) return null
    return (
      PLACES.find((item) => norm(item.name) === wanted) ||
      PLACES.filter((item) => {
        const pool = norm(item.name)
        return wanted.startsWith(pool + ' ') || pool.startsWith(wanted + ' ')
      }).sort((a, b) => b.name.length - a.name.length)[0] ||
      null
    )
  }
  const listed = new Map()
  ;(plan.places || []).forEach((place) => { if (place && place.name) listed.set(norm(place.name), place) })

  const visited = []
  days.forEach((day) => {
    day.items.forEach((item) => {
      if (item.kind !== 'sight' && item.kind !== 'gem') return
      const key = norm(item.title)
      if (!key || visited.some((entry) => entry.key === key)) return
      visited.push({ key, title: item.title, gov: item.gov, gem: item.gem })
    })
  })

  const places = visited.map((entry) => {
    const fromPlan = listed.get(entry.key) || [...listed.entries()].find(([key]) => key.startsWith(entry.key + ' ') || entry.key.startsWith(key + ' '))?.[1] || null
    const pool = poolMatch(entry.title)
    const gem = entry.gem || Boolean(fromPlan && fromPlan.gem) || Boolean(pool && pool.gem)
    return {
      name: entry.title,
      // the area is the place's own, never a fallback to the first governorate
      // of the trip: that is how Aswan places were being labelled Luxor
      area: (fromPlan && fromPlan.area) || (pool && pool.area) || govNames[entry.gov] || '',
      gov: govNames[entry.gov] || '',
      tag: (fromPlan && fromPlan.tag) || (pool && pool.tags && pool.tags[0]) || (gem ? 'Lesser known' : 'Worth seeing'),
      why: (fromPlan && fromPlan.why) || (pool && pool.why) || '',
      gem,
      img: (pool && pool.img) || '',
    }
  })

  // two places with almost the same name are told apart by their governorate
  const counts = {}
  places.forEach((place) => {
    const key = norm(place.name).split(' ').slice(0, 3).join(' ')
    counts[key] = (counts[key] || 0) + 1
  })
  places.forEach((place) => {
    const key = norm(place.name).split(' ').slice(0, 3).join(' ')
    if (counts[key] > 1 && place.gov && !place.name.includes('(')) place.name = `${place.name} (${place.gov})`
  })

  const total = plan.budget && plan.budget.total ? String(plan.budget.total) : 'estimate only'
  return {
    title: String(plan.title || 'Your trip'),
    summary: String(plan.summary || ''),
    govs: govs.length ? govs.map((id) => govNames[id] || id) : places.map((p) => p.area).filter(Boolean).slice(0, 2),
    days,
    places,
    budget: {
      currency: (plan.budget && plan.budget.currency) || answers.currency || 'USD',
      total,
      perPerson: (plan.budget && plan.budget.perPerson) || '',
      lines: ((plan.budget && plan.budget.lines) || []).map((line) => ({ label: String(line.label || ''), amount: String(line.amount || '') })),
      note: (plan.budget && plan.budget.note) || 'Estimates for planning only, not quotes.',
    },
    notes: (plan.notes || []).map(String),
    answers,
  }
}

const usable = (plan) => plan && Array.isArray(plan.days) && plan.days.length && plan.days.every((day) => Array.isArray(day.items) && day.items.length)

const GOV_NAMES = { cairo: 'Cairo', giza: 'Giza', luxor: 'Luxor', aswan: 'Aswan', redsea: 'Red Sea', sinai: 'South Sinai', matrouh: 'Matrouh', fayoum: 'Fayoum', alexandria: 'Alexandria', newvalley: 'New Valley', minya: 'Minya', sohag: 'Sohag', qena: 'Qena', beheira: 'Beheira' }

// What the model is sent. The city chips on the first screen are an older
// question, so they are left out: the governorates are the destination, and
// sending both let the model plan a trip nobody asked for.
function forModel(answers) {
  const { cities, ...rest } = answers
  return { ...rest, governorates: (answers.govs || []).map((id) => GOV_NAMES[id] || id), days: dayCount(answers.start, answers.end) }
}

export async function requestPlan(answers, onWait) {
  const remote = await call('/api/plan', { answers: forModel(answers) }, onWait)
  if (remote && usable(remote.plan)) {
    const plan = fill(remote.plan, answers)
    // a plan that covers half the trip, or recommends two places, is not a
    // plan: the offline engine answers instead of showing something thin
    const expected = dayCount(answers.start, answers.end)
    if (plan.days.length >= Math.max(2, expected - 1) && plan.places.length >= 3) {
      return { ...plan, source: 'ai' }
    }
  }
  // the offline plan goes through the same reconciliation, so the cards, the
  // route and the schedule agree there too
  return { ...fill(buildPlan(answers), answers), source: remote && remote.quota ? 'quota' : 'offline' }
}

export async function requestEdit(plan, instruction, onWait) {
  const remote = await call('/api/plan/edit', { plan, instruction }, onWait)
  if (remote && usable(remote.plan)) return { plan: { ...fill(remote.plan, plan.answers || {}), source: 'ai' }, reply: remote.reply || 'Updated.' }
  const local = editPlan(plan, instruction)
  return { plan: { ...local.plan, source: remote && remote.quota ? 'quota' : 'offline' }, reply: local.reply }
}

export function savePlan(plan) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(plan))
  } catch {
    /* private mode */
  }
}

export function loadPlan() {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export const plannerService = BASE
