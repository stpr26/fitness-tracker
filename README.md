# متتبع اللياقة والتغذية — Personal Fitness, Nutrition & Body Composition Tracker

An Arabic-first (RTL) web app for long-term personal tracking of body composition, calorie and macro targets, food intake, workouts, energy expenditure and progress.

- **Arabic UI** (Modern Standard Arabic, true RTL layout, Cairo font), light & dark themes, responsive for phone, tablet and desktop.
- **Your data stays yours.** It is stored on your device (IndexedDB) and can optionally sync to **your own** Supabase database, so redeploying or updating the code never touches it.
- **Food label scanner** (ماسح الملصق الغذائي) with **in-browser OCR** for Arabic + English labels. Free, no API key needed, and images never leave your device. Google Cloud Vision is available as an optional add-on.
- Hosted for free on **GitHub Pages** through the included GitHub Actions workflow.

| Guide | Language | For |
|---|---|---|
| [docs/USER_GUIDE.ar.md](docs/USER_GUIDE.ar.md) | العربية | Using the app day to day |
| [docs/TECHNICAL_GUIDE.md](docs/TECHNICAL_GUIDE.md) | English | Install, deploy, database, OCR, updates, backups, troubleshooting (beginner-friendly) |

## Quick start (local)

```bash
# requires Node.js 20+
npm install
npm run dev        # opens http://localhost:5173
npm test           # unit tests (calculations + OCR parser)
npm run build      # production build in dist/
```

## Features

| Area | What it does |
|---|---|
| Dashboard (لوحة التحكم) | Today's weight, body fat, target BF, estimated target weight, calories target/consumed/remaining, macros consumed and remaining, workout status, estimated deficit/surplus, plus a daily and 7-day interpretation |
| Profile & measurements | Age, sex, height, target BF %, waist, activity, notes. Full measurement history (never overwritten). BMI, fat mass, fat-free mass, Boer LBM, target weight, mass to lose or gain, time to goal |
| Daily requirements | Mifflin-St Jeor / Katch-McArdle / average BMR; TDEE via one activity factor **or** lifestyle factor + workout schedule (separate training-day and rest-day targets); goal and rate; manual deficit/surplus; protein per kg fat-free mass; fat %; carbs as the remainder; fiber. Rounded values and clearly labelled assumptions |
| Food log | Breakfast, lunch, dinner, snacks and other; search Arabic and English names (diacritic- and alef-insensitive); log by grams, ml or serving; add, edit, duplicate, delete, copy to today, copy the previous day; quick add; saved meals (templates); favourites and most-used foods first; water tracker; daily notes |
| Product database | Values per 100 g or 100 ml; Arabic and English names; brand, category, serving, optional saturated fat, fiber, sugar, sodium, ingredients, notes, image and barcode. Edit, duplicate, delete. An optional set of generic USDA reference foods (no brands are pre-filled) |
| Label scanner | Camera or upload → preprocessing → Tesseract.js (Arabic + English) → parser (Arabic-Indic digits, decimal commas, kJ→kcal, salt→sodium, multi-column per-100/per-serving) → review form with **missing** and **uncertain** flags → validation → save and/or log a portion. Nothing is saved without your approval and no value is guessed |
| Portion calculator | value × consumed ÷ reference amount, with grams, ml or servings; add the result to the log |
| Workouts | Weekly plan (sessions, muscle groups, exercises, sets/reps/weight, cardio, rest days) kept separate from the log of completed workouts (sets × reps × weight, durations, kcal estimates) |
| Energy & balance | Resistance, cardio and other kcal, or a manual total from a wearable. Explicit rules that prevent double counting exercise. Neutral daily and weekly interpretation |
| Progress | Weight with a 7-day moving average and trend line, BF % and fat mass, calories vs target, macros, deficit/surplus, training and rest days. Daily, weekly, monthly or custom ranges; this week vs previous weeks; progress toward target BF; nutrition report; print |
| Settings | Theme, storage status, JSON backup and restore (merge or replace), CSV export, Supabase sync, optional cloud OCR key |

## Architecture

```
React 18 + TypeScript + Vite + Tailwind CSS + Recharts
├─ Local storage: IndexedDB via Dexie (one `records` table, JSON bodies, soft deletes)
├─ Optional sync: Supabase (Postgres + Auth + Row Level Security), last-write-wins
├─ OCR: Tesseract.js 5 (WASM) with self-hosted Arabic + English models in /ocr
└─ Hosting: GitHub Pages (HashRouter, base path set by the workflow)
```

```
src/
  lib/        calc.ts (all formulas) · ocrParse.ts (label parser) · ocr.ts (Tesseract, preprocessing, barcode)
              db.ts (Dexie store) · sync.ts (Supabase) · backup.ts · series.ts · insights.ts · reference.ts
  components/ Layout, UI kit, FoodPicker, ProductForm
  pages/      Dashboard, Profile, Targets, FoodLog, Products, Scanner, PortionCalculator, Workouts, Energy, Progress, Settings
supabase/migrations/001_init.sql   database schema + RLS (idempotent)
.github/workflows/deploy.yml       test → build → deploy to Pages
scripts/copy-ocr-assets.mjs        copies OCR worker/WASM/language data into public/ocr at build time
```

## Medical disclaimer

All numbers are estimates from population equations. They are not medical advice. Consult a qualified professional for medical conditions, pregnancy, or aggressive diets.
