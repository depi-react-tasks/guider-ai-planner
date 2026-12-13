# Guider AI trip planner

The planner asks a short set of questions, sends the answers to Gemini, and returns a day-by-day plan with a budget, a set of places, and at least one place most visitors never reach. The traveller can then change anything and the plan is rebuilt, not just the chat.

- **Demo (no key, offline plan):** https://depi-react-tasks.github.io/guider-ai-planner/#/planner
- **Source:** this repository. The GitHub Pages site is the built `docs/` folder.

## The questions

Screen 1 is the preferences form that was already in the app (cities, dates, budget, travellers, interests). It is unchanged.

Screens 2 to 4 are new and all of them come from one list, `src/lib/planner/questions.js`:

| # | Question | Why it changes the plan |
| --- | --- | --- |
| 1 | Who is travelling with you? | A honeymoon, a family and a group of friends get different evenings |
| 2 | Budget level | Sets the hotels, the restaurants and how you move between cities |
| 3 | What kind of trip | History, sea and desert, food, art, or a mix |
| 4 | Which governorate | The destination question. Cities picked on screen 1 are pre-ticked here |
| 5 | Local food? | Decides whether the plan sends you to a koshary counter or a hotel restaurant |
| 6 | First time in Egypt? | A first visit earns the big sights, a return visit earns the quiet ones |
| 7 | How full should the days be? | Two, three or four stops a day |
| 8 | Anyone who cannot walk far? | Keeps stairs, sand and standing out of the plan |
| 9 | How will you move between cities? | Car, flights or trains changes the budget and the travel days |
| 10 | Early riser or slow start? | Sets the hour every day begins |

To change the questions, edit that list: each entry has its step, label, hint and options. The screens render whatever is in it. Adding a question is one object; removing one is deleting it.

## How the plan is made

1. The page posts the answers to `POST /api/plan` on the planner server.
2. The server asks Gemini for JSON in the shape the page expects, and checks it before using it.
3. If there is no key, the model errors, or it returns something unusable, the same answers go through `src/lib/planner/engine.js`, which builds a plan with no model at all. The page also falls back to that engine when the server is not running, so the public demo always finishes.

The itinerary page says which one produced the plan, so nobody is told a model wrote something it did not.

## Running it with your own key

```bash
npm install
cp server/.env.example server/.env      # then put the key after GEMINI_API_KEY=
npm run planner                          # API on http://localhost:4100
VITE_PLANNER_API=http://localhost:4100 npm run dev
```

Then open http://localhost:5173/#/planner. `GET http://localhost:4100/api/health` answers `{"ok":true,"ai":true}` when the key is picked up.

The key stays in `server/.env`, which is git-ignored, and the browser never sees it. It is the same key and model as the chatbot.

## Files

```
src/lib/planner/questions.js    every question, as data
src/lib/planner/places.js       governorates and the place pool
src/lib/planner/places-*.js     the place records, by region
src/lib/planner/engine.js       the offline planner and the edit rules
src/lib/planner/client.js       API call with the offline fallback
src/pages/Planner/Planner.jsx   the four-screen wizard
src/pages/Planner/Itinerary.jsx the plan page and "change anything"
server/planner.js               the API: /api/plan, /api/plan/edit, /api/health
server/planner-prompt.js        what the model is told, and the shape check
```

Nothing in the plan states a ticket price or an opening time. The budget is an estimate and the page says so.
