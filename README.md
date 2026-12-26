# HelpurWork — AI Document Agent

**Design Word, PowerPoint, and Excel documents from scratch — just pick a format, answer 6 dynamic questions, and the final document is 100% complete.**

[![Public Demo](https://img.shields.io/badge/status-public%20demo-063737)](https://github.com/Ayalna-Inovasi-Group/HelpurWork)
![React](https://img.shields.io/badge/React-19-063737?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522-0F766E?logo=node.js&logoColor=white)
![Output](https://img.shields.io/badge/output-DOCX%20%C2%B7%20PPTX%20%C2%B7%20XLSX-A25524)
![UI](https://img.shields.io/badge/design-Midcentury%20Touch-808000)
![License](https://img.shields.io/badge/license-portfolio%20demo%20%C2%B7%20all%20rights%20reserved-4A5D5D)

> An open-source portfolio project by **Ayalna Inovasi Group** — feel free to browse, try, fork, and contribute.
> This repository ships with a **SQLite demo database** (`backend/data/demo.sqlite`) filled with dummy data,
> so the whole app can run with just `npm install` + `npm run dev` — **no MySQL required**.

---

## What is HelpurWork?

HelpurWork is an *AI Document Agent* that assembles professional work documents **from scratch** — not from rigid templates:

| Format | Coverage |
| :--- | :--- |
| **DOCX (Word)** | Proposals, official letters with letterhead, contracts/MoUs, SOPs, reports, minutes — complete with letterhead, I./A./1. chapter numbering, budget tables + amount in words, and a signature block with a stamp space |
| **PPTX (PowerPoint)** | Pitch decks, company profiles, executive reports, training modules — `cover` / `split` / `cards` / `kpi` / `timeline` / `closing` layouts with **slideshow transitions and animations** |
| **XLSX (Excel)** | Financial reports, cash flow, budgets, project trackers, inventories — multi-sheet, colored headers, **live formulas** (`=SUM`, `=AVERAGE`, `=COUNT`, `=C5-D5`), currency formatting, status badges |

The flow is always the same and hard to misuse:

```
Choose a Format   →   6 Dynamic Questions            →   Generate Final 100% Complete
Word/PPT/Excel        (quick choices + free input)       (Live Preview + Live Editor + Export)
```

### Multilanguage: Indonesian (default) + English toggle

The whole product is bilingual and **Bahasa Indonesia (`id`) is the default language**:

- A compact `ID | EN` pill switch sits next to the light/dark toggle in the navbar, and is also available on
  the landing page, the sign-in modal, and the `/login` + `/register` pages.
- The choice is stored in `localStorage` (`helpurwork_lang`) and is sent to the API on every request
  (`X-HelpUrWork-Lang` header + `lang` field on `/api/chat*`), so **AI replies, the 6 dynamic questions,
  guardrail refusals, and automatic warnings all follow the active language**.
- Generated document content follows the active language unless the user explicitly asks for another
  language inside the prompt.
- Translation dictionaries live in `frontend/src/i18n/id.js` (default) and `frontend/src/i18n/en.js`,
  served through `frontend/src/context/LanguageContext.jsx` (`t('key')`, `raw('key')`, `setLang`,
  `toggleLang`) with automatic fallback to Indonesian. Backend copy lives in
  `backend/src/lib/lang.js` + `backend/src/lib/localPlansId.js`.

---

## Key Features

### 1. Public Landing Page + auto login/register popup + auto-resume prompt
- `/` opens without an account: a one-sentence hero composer, DOCX/PPTX/XLSX inspiration chips, and a 3-step explanation.
- Sending a prompt from the Landing Page opens the **Sign In / Sign Up** modal without a reload → after signing in, a session is created and the prompt is sent straight to the agent (**auto-resume prompt**).

### 2. Smart 3-stage flow (Pure AI Document Agent)
1. **Stage 1 — mandatory format choice.** Three choice cards (`POST /api/chat` → `phase: "choose_format"` + `format_choices`). The AI never guesses the file format.
2. **Stage 2 — 6 dynamic questions.** `POST /api/chat/plan` combines the prompt + chosen format + template skill profile and produces **exactly 6 questions** that mention your real topic (always validated 6/6). The plan is stored in the session (`document_json.plan`) so the wizard survives a reload.
3. **Stage 3 — 100% complete final document.** `POST /api/chat/generate` requires 6/6 answers (one missing → `422`), then maps them to a deterministic generator + live LLM. The result has **no red placeholders and no empty sections**.

### 3. Full Inline Rich Editor
- **`DocxLiveEditor`** — edit text, tables, letterhead, and the signature block directly in the page (like Word).
- **`PptxLiveEditor`** — change each slide's layout, transition, and animation, plus an interactive **Slideshow** to preview slide changes like a real presentation.
- **`XlsxLiveEditor`** — edit cells and formulas; formula values are evaluated right in the browser.
- Every manual edit syncs back to the backend (checklist & progress follow along).

### 4. Strict Guardrails (anti out-of-topic & anti prompt-injection)
- **Layer 1 — pre-filter** (`backend/src/lib/guardrails.js`) runs **before** the LLM is called (saves tokens): declines coding/script requests, unsafe requests, and jailbreak/prompt-injection attempts.
- **Layer 2 — `guardrail_status`** inside the system prompt: the LLM judges for itself in live mode.
- Every violation is automatically logged to `guardrail_logs`, creates an **automatic warning** in `user_warnings`, and shows as a banner on the user's screen. Document state is not modified; **bans are manual, by an admin only**.

### 5. Admin Dashboard (`/admin` & `/stats`)
- **User Management** — user CRUD, search, role/status filters, **ban/unban** with a reason, send warnings & view history.
- **AI Usage Statistics** — 4 KPIs, 7/30-day daily chart, top users, per-model breakdown (tokens & latency).
- **Guardrail / Violation Log** — list of violations (`out_of_topic` / `unsafe_command` / `prompt_injection`, detection layer, prompt content, AI refusal) + a quick **Ban User** button.
- **Server Stats** (`/stats`) — service status, CPU/RAM/Disk, uptime, AI metrics, and the last 10 logs (auto polling).

### 6. Midcentury Touch Design System
- Palette: `#E8C9CF` (dusty blush) · `#063737` (deep teal) · `#A25524` (burnt sienna) · `#808000` (olive).
- **Light / Dark Mode** persisted in `localStorage`.
- Typography: **`Shippori Antique B1`** for display/headings, **`Lexend`** for all UI text.

---

## Tech Stack

| Part | Stack |
| :--- | :--- |
| **Frontend** | React 19 · Vite 7 · Tailwind CSS 4 · Framer Motion 15 · React Router 7 |
| **Backend** | Node.js ≥ 22 (`better-sqlite3` 13 ships an N-API 10 prebuild) · Express 5 (ESM) · `docx` 9 · `pptxgenjs` 4 · `exceljs` 4 · `bcryptjs` · `jsonwebtoken` |
| **Desktop** | Electron 38 (bundled Node.js runtime — no external Node required) + `electron-builder` (macOS `.dmg`, Apple Silicon) |
| **Database** | **SQLite demo** (`better-sqlite3`, file `backend/data/demo.sqlite`) · optional **MySQL 8+/9** (`mysql2`) for live environments |
| **AI** | Any OpenAI Chat Completions-compatible endpoint · a **local document simulator** activates automatically when `AI_API_KEY` is empty |

---

## Quick Start (runs immediately, no MySQL)

Requires **Node.js ≥ 22** (needed by the `better-sqlite3` 13 N-API 10 prebuild). The packaged macOS app
bundles its own runtime, so **end users do not need Node.js at all**.

```bash
# 1) Clone & install dependencies
git clone https://github.com/Ayalna-Inovasi-Group/HelpurWork.git
cd HelpurWork
npm install            # concurrently (root)
npm run install:all    # backend + frontend dependencies

# 2) Prepare the backend configuration
cp backend/.env.example backend/.env
#    The example file already defaults to:  DB_DRIVER=sqlite  +  SQLITE_PATH=./data/demo.sqlite
#    so nothing needs to change to try the demo.

# 3) Run the app (API + web together)
npm run dev
```

| Service | Address |
| :--- | :--- |
| Web (Vite) | http://localhost:5173 |
| API (Express) | http://localhost:8787/api |
| Database | `backend/data/demo.sqlite` (SQLite, already seeded with dummy data) |

Open **http://localhost:5173** and sign in with one of the demo accounts below.

### Reset the demo database

```bash
npm run db:seed:demo
```

This command **rebuilds** `backend/data/demo.sqlite` from scratch (removes the old file, then refills it
with dummy data: users, sessions, DOCX/PPTX/XLSX documents, AI logs, guardrails, and warnings).
The script **never touches a MySQL database** — it only writes the `.sqlite` file.

Verify the demo database content at any time:

```bash
cd backend && node src/scripts/checkDemoDatabase.js
```

> ℹ️ `backend/data/demo.sqlite` is committed, so the file **changes** when you use the app
> (registering accounts, creating documents, etc.). Before opening a Pull Request, restore it with
> `npm run db:seed:demo` so the diff only contains your code changes.

---

## Desktop App (macOS `.dmg`)

HelpurWork can be packaged as a standalone macOS desktop app with **Electron + `electron-builder`**.
The desktop build bundles the Express backend, the built React frontend, and the SQLite demo database,
so you can double-click an app icon instead of running a terminal.

### How it works (`electron/main.js`)

1. On launch the app starts the bundled Express backend (`backend/src/server.js`) as a child process in
   **SQLite demo mode**, using a **writable copy** of `demo.sqlite` inside
   `~/Library/Application Support/HelpurWork/` (copied from the bundle on first launch) — the `.app`
   bundle itself is read-only on macOS.
2. The backend runs on **Electron's own bundled Node.js runtime** (`process.execPath` with
   `ELECTRON_RUN_AS_NODE=1`), so **end users do not need Node.js installed**. Electron 38 bundles
   Node ≥ 22 (N-API 10), which matches the bundled `better-sqlite3` N-API build. Spawning a bare `node`
   command is avoided on purpose — macOS GUI apps get a minimal `PATH`, which causes `spawn node ENOENT`.
3. It waits for `http://127.0.0.1:<port>/api/health` to respond, then opens a `1400×900`
   (`min 1024×680`) window with native macOS chrome that loads the SPA served by that same Express
   process, so `/api/*` routes and client-side routing work with zero CORS or path issues.
4. Startup failures are written to `~/Library/Application Support/HelpurWork/helpurwork.log` and shown in a
   native dialog (never as an uncaught exception). Set `HELPURWORK_NODE=/path/to/node` only if you
   deliberately want to run the backend on an external Node.js runtime.
5. On quit (`before-quit` / `window-all-closed`) the backend child process is shut down gracefully so no
   orphan Node process is left running.

### Run in development mode

```bash
npm install                 # root deps (electron, electron-builder, concurrently)
npm run install:all         # backend + frontend deps
npm run electron:dev        # builds the frontend, then opens the Electron window
```

### Build the `.dmg` installer

```bash
npm run build:mac           # builds the frontend + packages the macOS .dmg (arm64 / Apple Silicon)
```

The installer is written to `release/`, for example:
`release/HelpurWork-1.1.0-arm64.dmg`.

- `appId`: `com.ayalnainovasi.helpurwork` · `productName`: `HelpurWork`
- `mac.identity: null` — the build is ad-hoc/unsigned, so it builds on any Mac without a paid Apple
  Developer certificate. On first open macOS may ask you to confirm the app; use
  **Right-click → Open** (or *System Settings → Privacy & Security → Open Anyway*).
- If macOS still refuses to launch the app (quarantine flag from downloading an unsigned build), remove it
  with one command and reopen the app:

  ```bash
  xattr -cr /Applications/HelpurWork.app
  ```

- `release/` is listed in `.gitignore`: large `.dmg` binaries are **not** committed to Git. Attach them to a
  GitHub Release instead (see the release command below).

```bash
# Optional: publish the installer as a GitHub Release (requires the GitHub CLI)
gh release create v1.1.0 release/HelpurWork-1.1.0-arm64.dmg --title "HelpurWork v1.1.0 (macOS)"
```

> The packaged app needs **no external Node.js**: the backend runs on Electron's bundled runtime
> (`ELECTRON_RUN_AS_NODE=1`), which matches the bundled `better-sqlite3` N-API build. In development the
> normal web workflow (`npm run dev` / `npm run build`) is completely unaffected by the Electron wrapper.

---

## Demo Accounts

| Role | Email | Password | Status |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@demo.helpurwork.local` | `DemoAdmin123!` | active |
| User | `budi.santoso@demo.local` | `DemoUser123!` | active (owns 2 demo documents) |
| User | `siti.rahma@demo.local` | `DemoUser123!` | active (owns 1 demo document) |
| User | `andi.pratama@demo.local` | `DemoUser123!` | banned — example of the ban & warning flow |

> The credentials above are **for the local demo database only**. Never reuse these sample passwords on a production server.

### What is already inside the demo database

- **1 completed DOCX document (100%)** — *2026 Digital Training Funding Proposal*: letterhead + double rule, 5 numbered chapters, a Rp 21,500,000 budget table + amount in words, signature block and stamp space.
- **1 completed PPTX document (100%)** — *Ayalna Inovasi Group Company Profile Pitch Deck*: 7 slides with `cover`, `kpi`, `split`, `cards`, `content`, `timeline`, `closing` layouts plus transitions & animations.
- **1 completed XLSX document (100%)** — *2026 Financial Report & Operating Cash Flow*: 3 sheets (`Summary`, `Cash Flow`, `Realization`), colored headers, 21 formula cells (`=SUM`, `=AVERAGE`, `=COUNT`, `=C5-D5`), currency formatting, and an approval block.
- **20 AI usage log rows** spread over the last 7 days → the **AI Usage Statistics** chart on `/admin` looks alive immediately.
- **5 guardrail logs** (`out_of_topic` and `prompt_injection`) + **5 user warnings** → the **Guardrail / Violation Log** tab is neatly populated.


---

## Database: SQLite demo vs live MySQL

The backend picks the driver through the `DB_DRIVER` variable:

| `DB_DRIVER` | Description |
| :--- | :--- |
| `sqlite` *(default in `.env.example`)* | Uses the `SQLITE_PATH` file (default `./data/demo.sqlite`). No database server needed — ideal for demos, code review, and contributions. If the file is still empty, the backend seeds dummy data automatically on first run. |
| `mysql` | For live/production environments. Run `npm run db:setup` inside `backend` (creates the database + user + migrations + default admin). |

Tables in use (MySQL schema: `backend/migrations/001..003`, SQLite demo schema: `backend/migrations/sqlite_demo_schema.sql`):

| Table | Contents |
| :--- | :--- |
| `users` | `id`, `name`, `email` (unique), `password_hash` (bcrypt), `role` (`user`/`admin`), `status` (`active`/`banned`), `ban_reason`, `banned_at`, `created_at` |
| `chat_sessions` | Document sessions: `skill_id` (`document-agent`), `title`, `checklist_json`, `document_json`, `progress_percent`, `created_at`, `updated_at` |
| `chat_messages` | Conversation history: `role` (`user`/`assistant`), `content`, stable ordering via the `seq` column |
| `user_warnings` | Admin warnings **and** automatic guardrail warnings (`is_read`) |
| `ai_usage_logs` | Tokens & latency per AI call (basis for the AI Usage Statistics chart) |
| `guardrail_logs` | Guardrail violations: type, detection layer (`prefilter`/`llm`), user prompt, AI refusal |

> **Important note for collaborators:** `backend/data/store.json`, `backend/.env`, and all live data are **never** committed (see `.gitignore`). Only `backend/data/demo.sqlite` is intentionally committed — a dummy database that is safe to share.

### Switching to MySQL

```bash
# backend/.env
DB_DRIVER=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=helpurwork

cd backend && npm run db:setup   # creates database + user + migrations + default admin
```

---

## Project structure

```
backend/src           Express API: JWT auth, document chat/agent, admin, stats, DOCX/PPTX/XLSX exporters
backend/src/ai        documentAgentPrompt.js — global system prompt + strict guardrails
backend/src/ai/template  reference files for layout & palette (read as template skills, never modified)
backend/src/lib       db.js (MySQL/SQLite driver), guardrails, formatFlow (6 questions), finalDocument, simulator, telemetry
backend/src/lib/dbDrivers  SQLite adapter (better-sqlite3) for the demo database
backend/src/scripts   dbSetup.js (MySQL), seedDemoSqlite.js, checkDemoDatabase.js, other check scripts
backend/migrations    MySQL SQL schema (001..003) + sqlite_demo_schema.sql
backend/data          demo.sqlite (committed) · store.json (local, ignored)
frontend/src          React: Landing, Auth, Workspace + Live Editor, Admin, Stats, Light/Dark theme
frontend/src/i18n     Translation dictionaries: id.js (default) · en.js · translate.js — plus scripts/checkI18nKeys.mjs
frontend/src/context  Auth, Theme, and Language providers (language persisted in localStorage)
electron/             Electron main process (desktop wrapper: starts the backend + opens the app window)
release/              electron-builder output (.dmg installers — git-ignored)
docs/                 architecture notes, changelog, run guide (Obsidian vault)
```

---

## API Summary

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` · `/api/auth/login` | Sign up / sign in → `{ token, user }` (banned login → `403` + `ban_reason`) |
| `GET` | `/api/auth/me` | Profile of the signed-in user |
| `GET` | `/api/sessions` · `/api/sessions/:id` | List & detail of the user's documents (messages, checklist, document, progress) |
| `POST` | `/api/sessions` | Create a new document session (`{ title? }`) |
| `PATCH` | `/api/sessions/:id` · `/api/sessions/:id/document` | Rename · save manual edits from the Live Editor |
| `DELETE` | `/api/sessions/:id` | Delete a session together with its messages |
| `POST` | `/api/chat` | Guardrails → AI agent → save messages/checklist/document. Returns `phase: "choose_format"` + `format_choices` when no final document exists yet |
| `POST` | `/api/chat/plan` | `{ session_id, doc_type }` → `phase: "questions_ready"` + **exactly 6 dynamic questions** |
| `POST` | `/api/chat/generate` | `{ session_id, doc_type, questions?, answers }` → 100% complete final document (6/6 answers required) |
| `POST` | `/api/export/docx` · `/pptx` · `/xlsx` | Download the file from the user's `{ document }` or `{ sessionId }` |
| `GET` | `/api/me/warnings` · `PATCH /api/me/warnings/:id/read` | Warnings for the user & mark as read |
| `GET` | `/api/admin/users` (+ CRUD, `/ban`, `/unban`, `/warn`) | User management (admin only) |
| `GET` | `/api/admin/ai-usage?days=7\|30` | Summary + daily + top users + per model |
| `GET` | `/api/admin/guardrail-logs` | Guardrail violation logs + counts per type |
| `GET` | `/api/stats` · `/api/health` | Server metrics (admin) · public health check |


---

## Live AI mode (optional)

Without an `AI_API_KEY`, the app runs in **simulation mode** (local document simulator) — every UI feature,
guardrail, export, and the database still work, completely free.

To use a real LLM, fill in `backend/.env`:

```bash
AI_API_BASE_URL=https://api.openai.com/v1   # or any OpenAI-compatible endpoint
AI_API_KEY=your_api_key_here
AI_MODEL=gpt-4o-mini
# AI_MODEL_FALLBACKS=fallback-model-1,fallback-model-2
```

Then restart `npm run dev`. Check the provider connection with the **Test AI connection** button on `/stats` or:

```bash
curl http://localhost:8787/api/ai/ping
```

**Live mode never silently falls back to dummy data.** If the provider fails (timeout, `429/5xx`, truncated JSON,
output failing validation), the backend retries with a repair instruction and then replies `502`/`504` with the real
reason — no fake document is stored and your 6/6 answers stay intact so you can retry.

---

## Single-port mode (after building)

```bash
npm run build   # build the frontend into frontend/dist
npm start       # the backend serves dist + API at http://localhost:8787
```

---

## Changing the agent behaviour

There are no per-document template files. All agent rules live in one place:

- `backend/src/ai/documentAgentPrompt.js` — `AGENT_PROMPT_CORE` + `buildSystemPrompt` (document style, phases, visual rules).
- `backend/src/lib/guardrails.js` — `INJECTION_RULES`, `UNSAFE_HARD_RULES`, `CODING_RULES`, `REFUSAL_MESSAGES`, `AUTO_WARNING_MESSAGES`.
- `backend/src/lib/formatFlow.js` — the 6 dynamic questions, answer validation, mapping answers → generator.
- `backend/src/lib/documentFormats.js` — normalization & sanitization of DOCX/PPTX/XLSX document payloads.
- `backend/src/lib/finalDocument.js` — deterministic document generator (formal documents, slides, spreadsheets).

---

## Contributing

Contributions are very welcome — issues, feature ideas, bug fixes, and documentation alike.

1. **Fork** this repository and clone your fork.
2. Create a new branch with a clear name:
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. Run the app with the demo database (`npm run db:seed:demo` if you need a reset) and make sure there are no console errors.
4. Keep secrets secret: **never commit** `backend/.env`, `backend/data/store.json`, or any personal data.
5. Commit with a descriptive message, then push and open a **Pull Request**:
   ```bash
   git commit -m "feat: add PDF format support"
   git push origin feat/your-feature-name
   ```
6. In the PR description, explain the problem solved, the approach used, and how to test it.

Need help deciding where to start? Open an **Issue** with the question label — we are happy to help.

---

## License & copyright

Released as a public portfolio demo for review, learning, and collaboration.
The code may be studied and forked for experiments; see the note below regarding commercial use.

**© 2026 Ayalna Inovasi Group. All rights reserved.**

The names, logos, and visual identity of Ayalna Inovasi Group may not be used to imply affiliation or
endorsement without written permission.

