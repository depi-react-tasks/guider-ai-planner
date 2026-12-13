// What the model is told, and what it is allowed to return.
// The plan shape below is the same object the offline engine returns, so the
// itinerary page does not care which one produced it.

export const SYSTEM = `You are the trip planner inside Guider, an Egypt tourism app.
You are given a traveller's answers as JSON. Return one personalised plan as JSON only, no prose around it.

Rules:
- Respect every answer. The governorates they picked decide where they go. Their dates decide the number of days.
- Use the budget level to choose hotels, restaurants and transport, and say which.
- At least one place must be genuinely lesser known: not a headline sight, with one sentence on why it is worth the detour. Two if the trip is longer than four days.
- Never invent ticket prices, opening hours or phone numbers. Give rough money only in the budget block, as estimates.
- If someone cannot walk far, do not put them on stairs and sand without saying so.
- Write plainly, in short sentences, British spelling. No marketing language.

Return this shape:
{"title":"...","summary":"two sentences","days":[{"n":1,"title":"...","items":[{"time":"09:00","title":"...","note":"one or two sentences","kind":"sight|gem|food|move"}]}],"places":[{"name":"...","area":"...","tag":"...","why":"...","gem":true}],"budget":{"currency":"USD","total":"$1,240","perPerson":"$620","lines":[{"label":"...","amount":"$520"}],"note":"..."},"notes":["..."]}`

export const EDIT_SYSTEM = `You are the trip planner inside Guider. You are given an existing plan as JSON and one instruction.
Change only what the instruction asks for and keep everything else identical. Return the whole plan in the same JSON shape, plus a "reply" field: one or two sentences telling the traveller what you changed. Never invent prices or opening hours.`

// A model answer is only used if it has the bones of a plan. Anything else
// falls back to the offline engine, so the page never renders an empty day.
export function validPlan(plan) {
  if (!plan || typeof plan !== 'object') return false
  if (!Array.isArray(plan.days) || !plan.days.length) return false
  if (!plan.days.every((day) => Array.isArray(day.items) && day.items.length)) return false
  if (!Array.isArray(plan.places) || !plan.places.length) return false
  if (!plan.budget || !plan.budget.total) return false
  return true
}

export function normalise(plan) {
  const days = plan.days.slice(0, 14).map((day, index) => ({
    n: Number(day.n) || index + 1,
    date: day.date || '',
    title: String(day.title || `Day ${index + 1}`),
    items: (day.items || []).slice(0, 8).map((item) => ({
      time: String(item.time || ''),
      title: String(item.title || ''),
      note: String(item.note || ''),
      kind: ['sight', 'gem', 'food', 'move'].includes(item.kind) ? item.kind : 'sight',
      gem: Boolean(item.gem) || item.kind === 'gem',
    })),
  }))
  return {
    title: String(plan.title || 'Your trip'),
    summary: String(plan.summary || ''),
    govs: Array.isArray(plan.govs) ? plan.govs : [],
    days,
    places: plan.places.slice(0, 8).map((place) => ({
      name: String(place.name || ''),
      area: String(place.area || ''),
      tag: String(place.tag || (place.gem ? 'Lesser known' : 'Worth seeing')),
      why: String(place.why || ''),
      gem: Boolean(place.gem),
      img: place.img || 'img/place-giza-v2.jpg',
    })),
    budget: {
      currency: plan.budget.currency || 'USD',
      total: String(plan.budget.total || ''),
      perPerson: String(plan.budget.perPerson || ''),
      lines: (plan.budget.lines || []).map((line) => ({ label: String(line.label || ''), amount: String(line.amount || '') })),
      note: String(plan.budget.note || 'Estimates for planning only, not quotes.'),
    },
    notes: (plan.notes || []).map(String),
  }
}
