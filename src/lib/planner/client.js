// Talks to the planner server when one is configured, and to the offline
// engine when there is not. The page never waits on the network to work.
import { buildPlan, editPlan } from './engine.js'

const BASE = (import.meta.env.VITE_PLANNER_API || '').replace(/\/$/, '')
const KEY = 'guider_plan_v1'

async function call(path, body) {
  if (!BASE) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function requestPlan(answers) {
  const remote = await call('/api/plan', { answers })
  if (remote && remote.plan && Array.isArray(remote.plan.days) && remote.plan.days.length) {
    return { ...remote.plan, source: remote.source || 'ai' }
  }
  return buildPlan(answers)
}

export async function requestEdit(plan, instruction) {
  const remote = await call('/api/plan/edit', { plan, instruction })
  if (remote && remote.plan && Array.isArray(remote.plan.days) && remote.plan.days.length) {
    return { plan: { ...remote.plan, source: remote.source || 'ai' }, reply: remote.reply || 'Updated.' }
  }
  return editPlan(plan, instruction)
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

export const plannerOnline = Boolean(BASE)
