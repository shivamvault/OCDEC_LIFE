<div align="center">

# OCDEC — Personal Life OS

**Your Life. Your System. Your Control.**

A local-first, cloud-synced personal life operating system that brings daily execution, calendar scheduling, life mapping, habit tracking, vision boards, and deep focus into one calm, unified workspace.

[![Live App](https://img.shields.io/badge/Live_App-ocdec--life.vercel.app-1C1917?style=for-the-badge)](https://ocdec-life.vercel.app)
[![React 19](https://img.shields.io/badge/React-19-4A7856?style=for-the-badge&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-43647D?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-Cloud_Sync-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)

</div>

---

## Highlights

- **Local-First & Offline-Ready:** Instant reads and writes via **Dexie (IndexedDB)** with PWA support and automatic 5-minute rolling local snapshots.
- **Multi-User Cloud Sync:** Optional **Supabase** authentication (Email/Password + Google OAuth) with isolated per-user workspaces (Row Level Security) and automatic cross-device sync.
- **System-Aware Minimal UI:** Follows your OS light/dark preference by default with a warm neutral palette, smooth transitions, and full keyboard navigation.
- **Undo / Redo Everything:** Full `Ctrl+Z` / `Ctrl+Y` history across tasks, categories, habits, vision cards, and Life Map layouts.

---

## Core Modules

| Module | Description |
| :--- | :--- |
| **My Day** | Daily command center with natural-language Quick Add (`A`), priority/date/time sorting, collapsible groups (*Overdue*, *Today's Priorities*, *Other Tasks*, *Completed*, *Upcoming*), and a slide-over task detail drawer. |
| **Calendar** | Scrollable 24-hour Google Calendar-style Day, Week, Month, and Schedule views with 15-minute drag-and-drop scheduling, block resizing, overlap handling, and `.ics` import/export. |
| **Interactive Life Map** | Infinite, zoomable radial canvas (`@xyflow/react`) centered on your profile, branching into customizable life categories with nested subcategories, focus-branch filtering, and custom links. |
| **Habit Journal** | Compact spreadsheet-style tracker with **Today**, **Weekly**, and **Monthly** views; supports Yes/No, Numeric, Duration, and Frequency habits, custom schedules, skips/pauses, and daily reflections. |
| **Vision Board** | North Star vision cards organized by horizon (*Short-Term*, *This Quarter*, *This Year*, *Long-Term*) with cover imagery and milestones. |
| **Forest Focus & Leaderboard** | Pomodoro & custom focus timer with virtual tree planting, personal forest stats, streaks, Picture-in-Picture / floating mode, and a real-time **Supabase** global leaderboard. |
| **Temp Board** | Freeform brainstorm canvas starting from a center tile with pastel sticky notes, checklists, links, resizable cards, snapshots, and JSON backup/restore. |
| **Notifications & Integrations** | Live Notification Drawer for overdue/due tasks, events, and habits; desktop browser alerts; `.ics` calendar sync; and Google Drive resource links. |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4
- **Canvas & Spatial UI:** `@xyflow/react`
- **Local Persistence & State:** Dexie (IndexedDB), Zustand
- **Cloud Auth, Sync & Realtime:** `@supabase/supabase-js` (PostgreSQL + RLS + Realtime)
- **Utilities & Testing:** `date-fns`, `lucide-react`, Vitest, Testing Library, `fake-indexeddb`

---

## Getting Started

### 1. Clone & Run Locally

```bash
git clone https://github.com/shivamvault/OCDEC_LIFE.git
cd OCDEC_LIFE
npm install
npm run dev
```

### 2. Enable Cloud Sync & Leaderboard (Optional)

1. Create a free project at [supabase.com](https://supabase.com) and run [supabase/schema.sql](./supabase/schema.sql) in the **SQL Editor**.
2. Create `.env.local` in the project root (see [.env.example](./.env.example)):

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
```

3. Restart `npm run dev`.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check (`tsc -b`) and build optimized production chunks |
| `npm test` | Run the Vitest unit test suite (`vitest run`) |
| `npm run preview` | Preview the production build locally |

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + K` or `/` | Open Command Palette |
| `Q` | Open Quick Add Task modal |
| `A` | Focus Quick Add bar in My Day |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Y` | Undo / Redo recent changes |
| `Alt + Left` / `Alt + Right` | Navigate Back / Forward |
| `G` then `D` / `C` / `M` / `H` / `G` / `F` / `B` | Jump to My Day, Calendar, Life Map, Habits, Vision Board, Focus, or Temp Board |
| `Esc` | Close active modal or drawer |

---

## Security & Reliability

- **Row-Level Security (RLS):** Every user's cloud records in `ocdec_records` are strictly isolated via `auth.uid() = user_id`.
- **Hardened HTTP Headers:** Configured in [vercel.json](./vercel.json) (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS).
- **Resilience:** Global React `ErrorBoundary`, validated file uploads, rate-limited auth/sync actions, and 1-click JSON export/restore.

---

## Project Structure

```text
├── public/                 # PWA manifest, service worker, icons & themes
├── supabase/
│   └── schema.sql          # Multi-user RLS tables & Realtime leaderboard schema
├── src/
│   ├── components/
│   │   ├── calendar/       # Day / Week / Month / Schedule calendar
│   │   ├── category/       # Life Category & subcategory dashboards
│   │   ├── common/         # AuthModal, NotificationDrawer, CommandPalette, ErrorBoundary
│   │   ├── focus/          # Forest Focus Studio & live leaderboard
│   │   ├── goals/          # Vision Board
│   │   ├── habits/         # Compact habit matrix (Today / Weekly / Monthly)
│   │   ├── integrations/   # Calendar ICS, Drive links & desktop alerts
│   │   ├── layout/         # Collapsible sidebar, theme toggle & profile dock
│   │   ├── lifemap/        # Interactive radial Life Map canvas
│   │   ├── modules/        # Finance & category trackers
│   │   ├── myday/          # My Day task workspace & timeline
│   │   ├── scratchboard/   # Temp Board brainstorm canvas
│   │   ├── settings/       # Profile, Cloud Sync & JSON backup/restore
│   │   └── tasks/          # Task Detail drawer & Quick Add modal
│   ├── db/                 # Dexie IndexedDB schema, seed data & undoable actions
│   ├── services/           # Supabase auth, two-way cloud sync, ICS, layout & backup engines
│   ├── store/              # Zustand UI & navigation store
│   ├── test/               # Vitest unit tests
│   └── types/              # Core TypeScript domain models
└── vercel.json             # Production security headers & SPA routing
```
