# Guider — full app (all Stitch screens in React)

Every screen from the new Google Stitch project (`15015084219580737454`) built as React pages on the team design system, with the routing wired so each page leads where the design says.

Live demo: https://depi-react-tasks.github.io/guider-full-app/

## Pages and routes

| Screen | Route |
| --- | --- |
| Login (app opens here) | `#/` and `#/login` |
| Sign Up | `#/signup` |
| Password Recovery | `#/forgot-password` |
| Home | `#/home` |
| Explore Destinations | `#/explore` |
| Destination Details | `#/explore/:slug` |
| Trips Listing | `#/trips` |
| Trip Details | `#/trips/:slug` |
| Booking Request (3 steps) | `#/trips/:slug/book` |
| Tour Guides Directory | `#/guides` |
| Guide Profile | `#/guides/:slug` |
| Guide Booking Request (3 steps) | `#/guides/:slug/book` |
| AI Trip Planner | `#/planner` |
| AI Itinerary + Chat | `#/planner/itinerary` |
| My Account | `#/account` |
| Saved AI Trips | `#/account/trips` |
| My Booking Requests | `#/account/bookings` |
| Share a Hidden Gem | `#/account/share-gem` |
| Contact Us | `#/contact` |
| FAQs | `#/faqs` |
| About | `#/about` |

## Flow

Login → Home → Explore → destination page → Save (a guest is sent to login and returns to the same place, then it saves) → Trips → Trip Details → Book This Trip (guest → login → back to the form) → 3-step request → My Booking Requests. Tour Guides follows the same shape. The AI planner runs preferences → generated itinerary with the chat panel. My Account holds trips, wishlist, contributions and Share a Hidden Gem.

## Design system

The styling is the team's Tailwind v4 file as `src/index.css`: brand green `#006B5A`, gold `#F4B446`, footer `#0B4044`, Plus Jakarta Sans. The Stitch screens came with their own navy/teal palette because Stitch had no brand tokens; the team palette is the source of truth here, so the structure of the new design sits on the team tokens. To switch to the Stitch navy set, change the `--brand-*` values in `:root`.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # output goes to dist/
npm run preview
```

`vite.config.js` uses `base: './'` and the app uses `HashRouter`, so every route resolves on refresh on GitHub Pages or any static host.

## Data

All content is local mock data in `src/data/`: 9 destinations, 6 curated trips, 6 tour guides, 6 booking requests, saved AI trips, wishlist and FAQ groups. There is no backend call and no payment step anywhere: trips and guides use a booking request model, and a request stays Pending until the organiser accepts it. Login and sign up start a demo session in the browser.
