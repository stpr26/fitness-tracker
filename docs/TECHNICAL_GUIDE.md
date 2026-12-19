# Technical Guide

This guide assumes **no prior experience** with GitHub Pages, databases or deployment pipelines. Follow the sections in order the first time.

---

## 1. Architecture in plain words

| Piece | What it is | Where it runs |
|---|---|---|
| The website | A static React app (HTML/JS/CSS) | GitHub Pages (free) |
| Your data | A database inside your browser (IndexedDB) | Your phone or computer |
| Cloud sync (optional) | A Postgres database you own on Supabase | Supabase (free tier is enough) |
| Label OCR | Tesseract.js running as WebAssembly | Inside your browser |

The website and your data are **completely separate**. GitHub only holds code. Updating or redeploying the code replaces files on GitHub Pages; it never touches IndexedDB or Supabase.

**How data is stored.** Every record (profile, measurement, product, food entry, workout…) is one row in a single table, `records`, with its content in a JSON column `data`. Adding a field in a future version therefore needs no database migration, and old records simply get default values when read. Deletions are *soft* (`deleted = true`) so they can sync to other devices.

**How sync works.** Each local change is marked `dirty`. Every few seconds after a change, every 60 seconds, and whenever the window regains focus or goes online, the app:
1. **pushes** dirty records (`upsert` keyed on `user_id + collection + id`), then
2. **pulls** rows whose `server_updated_at` is newer than the last pull.

If the same record was changed on two devices, the most recent edit (client timestamp) wins.

---

## 2. Requirements

- **Node.js 20 or newer**: download the LTS version from <https://nodejs.org>. Check it with `node -v`.
- **Git**: <https://git-scm.com/downloads>. Check it with `git --version`.
- A free **GitHub** account.
- *(Optional)* a free **Supabase** account at <https://supabase.com>.

---

## 3. Run the project locally

```bash
cd fitness-tracker
npm install          # downloads dependencies (1–2 minutes the first time)
npm run dev          # starts the app at http://localhost:5173
```

Other commands:

| Command | Purpose |
|---|---|
| `npm test` | Runs the unit tests: BMR/TDEE/targets, energy double-counting rules, the portion formula and the OCR parser |
| `npm run build` | Creates the production site in `dist/` |
| `npm run preview` | Serves `dist/` locally to check the production build |

`npm run dev` and `npm run build` first run `scripts/copy-ocr-assets.mjs`, which copies the Tesseract worker, the WASM engine and the Arabic and English language models from `node_modules` into `public/ocr/` (about 13 MB). That folder is git-ignored and is regenerated on every build.

---

## 4. Upload the project to GitHub

1. Sign in to GitHub → **New repository** → name it, for example `fitness-tracker` → choose **Private** or **Public** → **Create repository**. Don't add a README; the project already has one.
2. In a terminal inside the project folder:

```bash
git init
git add .
git commit -m "Initial version"
git branch -M main
git remote add origin https://github.com/<your-username>/fitness-tracker.git
git push -u origin main
```

> GitHub may ask you to sign in. Use your username, and a *Personal Access Token* as the password (GitHub → Settings → Developer settings → Personal access tokens), or sign in with GitHub Desktop.

**Never commit `.env` files or secret keys.** `.gitignore` already excludes `.env` and `.env.local`.

> GitHub Pages on a **private** repository requires a paid GitHub plan. On a free plan, make the repository public. This is safe: the repository holds only code, never your data.

---

## 5. Configure GitHub Pages

1. On your repository: **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push any commit to `main`, or open **Actions → Deploy to GitHub Pages → Run workflow**.
4. Wait for the green check mark (about 2 minutes). Your site will be at
   `https://<your-username>.github.io/fitness-tracker/`

The workflow (`.github/workflows/deploy.yml`) installs dependencies, **runs the tests**, builds the site with the correct base path (`/<repo-name>/`, or `/` for a `<username>.github.io` repository) and publishes it. Deep links work because the app uses hash URLs (`…/#/food`).

---

## 6. Connect the database (optional, recommended)

Without Supabase the app works fully, but your data exists only in that one browser. With Supabase it is also kept in your own cloud database and shared between your devices.

### 6.1 Create the project
1. <https://supabase.com> → **New project** → choose a name, a strong database password (store it safely) and the nearest region → **Create**.
2. Wait about 1 minute for it to be ready.

### 6.2 Create the table (migration)
1. In Supabase: **SQL Editor → New query**.
2. Open `supabase/migrations/001_init.sql` from this project, copy everything, paste it in and click **Run**.
3. You should see "Success. No rows returned".

The script is **idempotent and non-destructive**: it uses `create … if not exists` and never drops tables or deletes rows. Running it again is safe.

### 6.3 Authentication
1. **Authentication → Providers → Email**: keep it enabled.
2. **Authentication → URL Configuration → Site URL**: set it to your GitHub Pages address, for example `https://<user>.github.io/fitness-tracker/`. Add `http://localhost:5173` under *Redirect URLs* for local testing.
3. *(Personal use tip.)* After you create your own account, you can turn off **Allow new users to sign up** (Authentication → Providers / Sign In settings) so nobody else can register on your project.

### 6.4 Keys: which one is safe?
In **Project Settings → API** (or **API Keys**):

| Key | Where it can go |
|---|---|
| **Project URL** | Safe to put in the app |
| **anon / publishable key** | Safe to put in the app. It is designed for browsers, and Row Level Security restricts each user to their own rows |
| **service_role / secret key** | **Never** in the app, the repository or GitHub variables. It bypasses all security. The app refuses it if you paste it |

### 6.5 Give the keys to the app
- **Recommended — at build time (every device, every user):** on GitHub, **Settings → Secrets and variables → Actions → Variables tab → New repository variable**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then re-run the workflow. Every visitor then sees the sign-in screen automatically.
- **Alternative — in the app:** while accounts are not configured, **الإعدادات والنسخ الاحتياطي → الحساب والمزامنة السحابية** lets you paste the URL and anon key for that browser only.
- **Local development:** copy `.env.example` to `.env.local` and fill in both values.

### 6.6 Accounts, sign-in and multiple users
- Once configured, the app opens on a **sign-in screen** (تسجيل الدخول / حساب جديد / نسيت كلمة المرور). Each person creates an account with e-mail + password.
- Each account's data is private (RLS) and appears on **any device** where that account signs in.
- On each device every account gets its **own local IndexedDB database** (`fitness-tracker-ar-u-<user id>`), so several people can even share one browser without mixing data. Signing out keeps that account's local copy for the next sign-in.
- Data entered before accounts were enabled (database `fitness-tracker-ar`) is offered — once per device — to the first account that signs in.
- Sign-up policy: keep **Allow new users to sign up** enabled while people still need to register; disable it afterwards if you want a closed group. For simplicity disable **Confirm email** (the built-in mailer is rate-limited); if you keep it, the confirmation and password-reset links must be opened **in the same browser** that requested them (PKCE flow).

### 6.8 Admin account and the shared food/meal catalog (migration 002)
1. Supabase → **SQL Editor → New query** → paste `supabase/migrations/002_admin_and_catalog.sql` → **Run** (safe to re-run; never deletes data).
2. Sign up in the app with the e-mail you want as the owner, then make that account an admin:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'YOUR-EMAIL@example.com'
   on conflict do nothing;
   ```
3. Reload the site: **لوحة المدير** appears in the menu (only for admins).
   - *Users tab*: totals (`admin_stats()`), users list with name/e-mail/activity (`admin_users()`), CSV export, account deletion (`admin_delete_user()`, cascades to the user's data). Passwords are never readable.
   - *Catalog tab*: add/edit/delete shared foods and meals (table `catalog`, readable by every signed-in user, writable only by admins via RLS), import the generic reference foods, or copy items from your own products.
4. Users see catalog items in search and in their product list ("من قاعدة الموقع"). Editing one saves a private copy in their own `records` (same id, `fromCatalog: true`); hiding saves `hidden: true`; "استعادة الأصل" deletes the private copy. The shared item never changes for others.

All admin functions are `security definer` and check `public.is_admin()` first; they were tested on PostgreSQL 16 with RLS for admin, normal user and anonymous roles.

### 6.9 Importing a food database file (admin)

In **Admin → Site database → Upload database file** the admin can load many foods at once:

- Formats: Excel `.xlsx`, CSV/TSV (including Open Food Facts exports), JSON (including this app's backup file).
- Columns are matched automatically from Arabic or English headers (for example `الاسم بالعربية`, `السعرات`, `البروتين`, `product_name_ar`, `energy-kcal_100g`, `proteins_100g`, `sodium_100g`). Every match can be changed before uploading.
- Options: values per 100 g, per 100 ml or per serving (converted to per 100), sodium unit (mg or g), default category, a source note, "only rows with an Arabic name", and skip or update existing items.
- Each row is validated (name present, energy and macros present, macros not above 100 g, saturated fat ≤ fat). Rejected rows are listed with the reason. kJ is converted to kcal and salt to sodium when needed.
- Items with a barcode get the id `bc-<barcode>`; others get a stable id from name + brand, so uploading the same file again does not create duplicates.
- A ready template (`قالب-قاعدة-الأغذية.csv`) can be downloaded from the dialog and filled in Excel.

Licences: Open Food Facts data is under the ODbL (credit "Open Food Facts" and share changes to the data under the same licence). USDA FoodData Central is public domain. Check the terms of any other source before uploading it.

### 6.7 Security summary
- RLS policies: `select/insert/update/delete … using (auth.uid() = user_id)`, so each user can only see and change their own rows.
- The `anon` role has no table access at all.
- The anon key appearing in the built JavaScript is expected and safe under RLS.

---

## 7. Configure OCR

### Default: local, free and private
Nothing to configure. Tesseract.js 5 with the `ara` and `eng` LSTM models is self-hosted at `/<base>/ocr/`. The first scan loads about 5 MB of language data, which the browser then caches. Images are processed on the device and are never uploaded.

Processing pipeline (`src/lib/ocr.ts`, `src/lib/ocrParse.ts`):
1. Image scaled to 1400–2400 px, converted to grayscale, contrast stretched, with optional Otsu binarization ("تحسين التباين") and rotation.
2. Tesseract runs in single-block mode with interword spaces preserved. Each line is **rebuilt from its word boxes** because Tesseract's own line text can glue RTL table columns together (`65 110` → `65110`).
3. The parser normalizes Arabic-Indic and Persian digits, `٫` and decimal commas, `:` misread as a decimal point, and `£` misread for `غ`. It removes unit-only brackets such as `(غ)` or `)8(`, matches Arabic and English nutrient keywords, converts kJ → kcal (÷ 4.184) and salt → sodium (× 400 mg/g), and detects per-100 g, per-100 ml and per-serving columns.
4. The review form marks values as **missing** (not found) or **uncertain** (low line confidence, ambiguous column, or derived). Validation blocks impossible values (macros above the reference weight, saturated fat above total fat, a missing required field) and warns when label energy disagrees with 4/4/9 × macros.

**Limitations.** Accuracy depends on the photo. Glossy or curved packaging, tiny print, decorative fonts and low light all reduce it. Arabic recognition is generally weaker than English. If a label has both languages, the English part is often read more reliably. Product names are only *suggested* and are never filled in automatically.

### How the local scanner reads a label

1. The photo is rotated and cropped (the user can draw a rectangle around the table) and scaled so the text is a good size for Tesseract.
2. Illumination correction divides each pixel by the local background brightness (removes shadows and glare gradients); light text on a dark background is detected and inverted.
3. Several readings are made: corrected grayscale, local (Bradley) black-and-white, automatic page layout, inverted colours when nothing was read, and a zoom on the table found from the first reading when the user did not crop. It stops as soon as a reading is complete and consistent.
4. Each line is rebuilt from word positions (right-to-left when it contains Arabic), so the columns of Arabic, English and bilingual tables line up the same way.
5. The parser repairs common misreads ("g" read as "9": `569` → 56, `3.59` → 3.5, sugar larger than carbohydrate, energy not matching macros; a table border read as "1"; kJ/kcal pairs), scores each reading (fields found, energy ≈ 4×protein + 4×carbs + 9×fat, OCR confidence), keeps the best one, fills gaps from the others and marks values that differ between readings as uncertain.

On a test set of 20 degraded label photos (tilt, shadow, glare, blur, dark labels), correct values rose from 60 to 80 out of 128 without cropping (89 with a crop) and wrong values fell from 51 to 23 (Arabic-Indic digit labels excluded: the bundled Tesseract Arabic model reads ٠–٩ poorly; use the cloud option or type them).

### Optional: Google Cloud Vision
If local OCR is insufficient for some Arabic packaging:
1. Google Cloud Console → create a project → enable **Cloud Vision API** → set up billing (required by Google even for the free tier).
2. **APIs & Services → Credentials → Create credentials → API key**. **Restrict** it to the *Cloud Vision API* and to your site (HTTP referrer `https://<user>.github.io/*`).
3. In the app: Settings → *ماسح الملصق: خدمة سحابية اختيارية* → paste the key.
4. The scanner then shows a "خدمة سحابية" (cloud service) tab.

**Costs and privacy:** Google typically gives 1,000 images per month free, then charges per 1,000 images (check current pricing). When the cloud tab is used, the label image is sent to Google. The key is stored only in that browser's localStorage. It is never committed or synced.

### Barcode scanning
The barcode button uses the browser's built-in `BarcodeDetector` (Chrome/Edge on Android and desktop). It is hidden on browsers without support (Safari and Firefox at the time of writing); you can type the barcode instead. Barcodes are searchable in the product database. No external barcode database is queried, so the app never invents product values.

---

## 8. Update the application

1. Change the code (or replace files with a newer version).
2. Run `npm test`, then `npm run build` locally to catch errors.
3. Commit and push:
   ```bash
   git add .
   git commit -m "Describe the change"
   git push
   ```
4. GitHub Actions tests, builds and redeploys automatically.

### How data is preserved during updates
- IndexedDB belongs to the **origin** (`https://<user>.github.io`). Redeploying to the same address keeps all local data.
- The Dexie schema is versioned (`db.version(1)`). If a future version needs a new index, add `db.version(2).stores({...})`. Dexie upgrades in place without deleting data. **Never** delete or rename the database name `fitness-tracker-ar`.
- New fields go inside the JSON `data`. Read them with defaults (see `useAppModel`, which merges `DEFAULT_PROFILE`).
- On Supabase, only ever add new migration files (`002_….sql`) using `alter table … add column if not exists`. Never `drop` anything.
- **Changing the repository name or moving to a custom domain changes the origin**, and the new address will start empty. Export a backup first, or use Supabase sync, then restore or sign in at the new address.

---

## 9. Backups

- **Settings → نسخة احتياطية كاملة (JSON)** downloads everything: profile, measurements, products (including images), food log, templates, workouts, energy, water and notes.
- **Restore → merge** adds records and updates matching ones without deleting anything. **Restore → replace** deletes current data first; with sync enabled, the deletions also propagate to the cloud.
- **CSV** exports (food log and measurements) open in Excel with Arabic text intact (UTF-8 BOM).
- Recommended: export a JSON backup weekly and keep it in cloud storage (Google Drive, iCloud…), even if you use Supabase.
- Supabase free projects pause after a period of inactivity. Opening the dashboard resumes them. Daily database backups are a paid Supabase feature, so your JSON exports are your free safety net.

---

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| Blank page on GitHub Pages | Check **Actions** for a failed run. Make sure Pages **Source = GitHub Actions**. Open the exact URL including the repo name and trailing slash |
| Page shows but styles or scripts are missing (404) | Wrong base path: the repo was renamed after deploying. Re-run the workflow |
| Workflow fails at `npm ci` | `package-lock.json` must be committed. Run `npm install` locally and commit it |
| Workflow fails at "Run tests" | A calculation or parser test broke. Run `npm test` locally to see which one |
| Sync status "خطأ في المزامنة" + table not found | Run `supabase/migrations/001_init.sql` in the SQL Editor |
| "Invalid API key" | Re-copy the **anon/publishable** key; make sure the URL is `https://<ref>.supabase.co` |
| Sign-up email link opens the wrong site | Set **Site URL** in Supabase Auth → URL Configuration |
| No confirmation email | Check spam. Supabase's built-in mailer has low rate limits. You can disable "Confirm email" for a personal project |
| Data missing on another device | Sign in with the same account in Settings and press "مزامنة الآن" |
| Data disappeared after clearing the browser | Restore the JSON backup, or sign in to Supabase to pull it back |
| OCR stuck on "loading" | The first run downloads the language data. Check the connection, then reload. In DevTools → Network, the `ocr/lang/*.traineddata.gz` files should return 200 |
| OCR values wrong | Retake the photo straight on, closer, with even light. Try "تحسين التباين" or rotate. Choose the correct column. Correct the fields by hand; the form flags suspicious values |
| Charts empty | They only use recorded data. Add measurements and log food on several days |
| `npm run dev` fails with Node errors | Use Node 20 or newer (`node -v`) |

---

## 11. Formulas used (for reference)

- BMI = kg ÷ m²
- Fat mass = weight × BF%. Fat-free mass (FFM) = weight − fat mass. LBM (Boer): ♂ 0.407W + 0.267H − 19.2; ♀ 0.252W + 0.473H − 48.3
- Target weight = FFM ÷ (1 − target BF%), assuming FFM is unchanged
- BMR: Mifflin-St Jeor 10W + 6.25H − 5A + 5 (♂) / −161 (♀); Katch-McArdle 370 + 21.6 × FFM
- TDEE: BMR × activity factor, **or** BMR × lifestyle factor + net exercise kcal, where net = (MET − 1) × kg × hours
- Daily adjustment = rate (kg/week) × 7700 ÷ 7, or a manual value
- Protein = g/kg FFM × FFM. Fat = max(% of kcal ÷ 9, 0.6 g/kg). Carbs = remainder ÷ 4. Fiber ≈ 14 g per 1000 kcal
- Day expenditure: a manual total wins; with the factor method, recorded exercise is **not** added; with the split method, recorded exercise **is** added
