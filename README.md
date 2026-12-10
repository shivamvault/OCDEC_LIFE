<div align="center">

# OCDEC - Personal Life OS

**Your Life. Your System. Your Control.**

A local-first personal life operating system that brings academics, career, projects, habits, calendar scheduling, vision boards, and daily execution into one calm, structured workspace.

</div>

---

## Core Modules

| Module | What It Does |
| :--- | :--- |
| **Interactive Life Map** | Infinite, zoomable radial canvas (`@xyflow/react`) centered on **Shivam**, branching into 11 core life categories with expandable nested subcategories, custom colors/shapes, focus mode, and undo/redo history. |
| **Temp Board** | Freeform scratchpad mind map starting from a center tile, supporting sticky notes, checklists, links, customizable connectors, snapshots, and JSON backup/restore. |
| **My Day** | Daily command center with natural-language Quick Add (`'A'`), priority/date/time sorting, collapsible task groups (*Overdue*, *Today's Priorities*, *Other Tasks*, *Completed*, *Upcoming*), focus timers, and a slide-over task detail drawer. |
| **Calendar** | Scrollable 24-hour Google Calendar-style Day, Week, Month, and Schedule views with 15-minute drag-and-drop scheduling, block resizing, conflict detection, recurring events, and `.ics` import. |
| **Vision Board** | North Star vision cards organized by horizon (*Short-Term*, *This Quarter*, *This Year*, *Long-Term Vision*) with cover imagery, milestones, and linked task progress sync. |
| **Habit Tracker** | Compact spreadsheet-style habit journal with **Today**, **Weekly**, and **Monthly** views; Yes/No, Numeric, Duration, and Frequency habit types; custom schedules, skip/pause tracking, and optional daily reflection. |
| **11 Life Categories** | Dedicated category dashboards for *College & Academics*, *Career & Professional Development*, *Personal Projects & Startups*, *Clubs & Organizations*, *Daily Tasks*, *Finance & Budget*, *Health & Fitness*, *Personal Goals*, *Social Life*, *Travel & Experiences*, and *Content Creation & Hobbies*. |
| **Integrations & Sync** | Google Calendar sync/import (`.ics`), Google Drive folder links, browser due-task notifications, full JSON backup/restore, and local-first conflict resolution. |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4
- **Canvas & Visualization:** `@xyflow/react`
- **State & Persistence:** Zustand + Dexie (IndexedDB) with local-first offline storage
- **Dates & Icons:** `date-fns`, `lucide-react`
- **Testing & Linting:** Vitest, Testing Library, `fake-indexeddb`, `oxlint`

---

## Getting Started

### Prerequisites

- Node.js 18+ and npm

### Installation & Development

```bash
git clone https://github.com/shivamvault/OCDEC_LIFE.git
cd OCDEC_LIFE
npm install
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check (`tsc -b`) and build production assets (`vite build`) |
| `npm test` | Run the Vitest unit test suite (`vitest run`) |
| `npm run lint` | Run `oxlint` across the codebase |
| `npm run preview` | Preview the production build locally |

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + K` or `/` | Open Command Palette |
| `Q` | Open Quick Add Task modal |
| `A` | Focus Quick Add bar in My Day |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Y` | Undo / Redo recent actions |
| `Alt + Left` / `Alt + Right` | Navigate Back / Forward |
| `G` then `M` / `B` / `D` / `C` / `G` / `H` | Jump to Life Map, Temp Board, My Day, Calendar, Vision Board, or Habits |
| `Esc` | Close active modal or detail drawer |

---

## Project Structure

```text
src/
├── components/
│   ├── calendar/       # Standalone Calendar view
│   ├── category/       # 11 Life Category dashboards
│   ├── common/         # Command palette & icon renderer
│   ├── focus/          # Focus timer modal
│   ├── goals/          # Vision Board & milestone-task linking
│   ├── habits/         # Compact habit matrix (Today / Weekly / Monthly)
│   ├── integrations/   # Google Calendar, Drive & notification settings
│   ├── layout/         # Persistent sidebar navigation
│   ├── lifemap/        # Interactive radial Life Map canvas
│   ├── myday/          # My Day task workspace & timeline engine
│   ├── scratchboard/   # Temporary mind-map board
│   ├── settings/       # Cloud sync & JSON backup/restore
│   └── tasks/          # Task detail drawer & Quick Add modal
├── db/                 # Dexie IndexedDB schema, seed data & CRUD actions
├── services/           # Habit, timeline, ICS importer, layout & sync engines
├── store/              # Zustand UI & navigation store
├── test/               # Vitest unit tests
└── types/              # Core TypeScript domain models
```
