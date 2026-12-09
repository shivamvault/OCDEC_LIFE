import { computeRadialLifeMapLayout } from '../services/lifeMapLayout';
import type { OcdecDatabase } from './database';
import type {
  AppSettings,
  DashboardWidgetConfig,
  LifeEdge,
  LifeNode,
} from '../types/models';

export const DEFAULT_USER_ID = 'shivam-local';

export const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'w-my-day', type: 'my_day', title: 'My Day Focus', visible: true, order: 0, span: 1 },
  { id: 'w-score', type: 'productivity_score', title: 'Productivity Score', visible: true, order: 1, span: 1 },
  { id: 'w-deadlines', type: 'upcoming_deadlines', title: 'Upcoming Deadlines', visible: true, order: 2, span: 1 },
  { id: 'w-goals', type: 'active_goals', title: 'Active Goals', visible: true, order: 3, span: 1 },
  { id: 'w-habits', type: 'habit_streaks', title: 'Habit Streaks', visible: true, order: 4, span: 1 },
  { id: 'w-categories', type: 'category_progress', title: 'Life Categories Progress', visible: true, order: 5, span: 2 },
  { id: 'w-agenda', type: 'calendar_agenda', title: 'Today & Upcoming Schedule', visible: true, order: 6, span: 1 },
  { id: 'w-notes', type: 'quick_notes', title: 'Pinned Notes', visible: true, order: 7, span: 1 },
];

export const CORE_CATEGORIES: Array<{
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  subcategories: Array<{ title: string; icon: string; description: string }>;
}> = [
  {
    id: 'cat-academics',
    slug: 'college-academics',
    title: 'College & Academics',
    description: 'Coursework, exams, research papers, grades, and academic milestones.',
    icon: 'GraduationCap',
    color: '#43647D',
    subcategories: [
      { title: 'Current Semester', icon: 'BookOpen', description: 'Active lectures, labs, and syllabus.' },
      { title: 'Assignments & Exams', icon: 'FileCheck', description: 'Upcoming submissions and test prep.' },
    ],
  },
  {
    id: 'cat-career',
    slug: 'career-professional',
    title: 'Career & Professional Development',
    description: 'Internships, job applications, networking, resume, and interview prep.',
    icon: 'Briefcase',
    color: '#8C5A3C',
    subcategories: [
      { title: 'Job & Internship Pipeline', icon: 'Send', description: 'Applications, referrals, and interviews.' },
      { title: 'Skills & Portfolio', icon: 'Award', description: 'Technical skills, certifications, and CV.' },
    ],
  },
  {
    id: 'cat-projects',
    slug: 'personal-projects-startups',
    title: 'Personal Projects & Startups',
    description: 'Side projects, product launches, MVPs, and startup experiments.',
    icon: 'Rocket',
    color: '#B85D38',
    subcategories: [
      { title: 'OCDEC Life OS', icon: 'Cpu', description: 'Architecture, roadmap, and release sprints.' },
      { title: 'Startup Ideas', icon: 'Lightbulb', description: 'Validation, user research, and prototypes.' },
    ],
  },
  {
    id: 'cat-clubs',
    slug: 'clubs-communities',
    title: 'Clubs, Communities & Organizations',
    description: 'Student clubs, hackathons, leadership roles, and community events.',
    icon: 'Users',
    color: '#6B5B7B',
    subcategories: [
      { title: 'Tech Club Leadership', icon: 'Flag', description: 'Workshops, meetings, and member onboarding.' },
    ],
  },
  {
    id: 'cat-daily',
    slug: 'daily-tasks-responsibilities',
    title: 'Daily Tasks & Responsibilities',
    description: 'Errands, chores, admin tasks, and everyday operational routines.',
    icon: 'CheckSquare',
    color: '#57534E',
    subcategories: [
      { title: 'Home & Errands', icon: 'Home', description: 'Groceries, maintenance, and personal admin.' },
    ],
  },
  {
    id: 'cat-finance',
    slug: 'finance-budget',
    title: 'Finance & Budget',
    description: 'Monthly budgets, expenses, savings goals, investments, and subscriptions.',
    icon: 'Wallet',
    color: '#4A7856',
    subcategories: [
      { title: 'Monthly Budget', icon: 'PieChart', description: 'Expense tracking and cashflow review.' },
      { title: 'Savings & Investments', icon: 'TrendingUp', description: 'Emergency fund and long-term portfolio.' },
    ],
  },
  {
    id: 'cat-health',
    slug: 'health-fitness-routine',
    title: 'Health, Fitness & Routine',
    description: 'Workouts, sleep hygiene, nutrition, medical checkups, and mindfulness.',
    icon: 'HeartPulse',
    color: '#A94D4D',
    subcategories: [
      { title: 'Workout & Training', icon: 'Dumbbell', description: 'Strength, cardio, and mobility sessions.' },
      { title: 'Sleep & Nutrition', icon: 'Moon', description: 'Daily hydration, meals, and recovery.' },
    ],
  },
  {
    id: 'cat-goals',
    slug: 'personal-goals-self-dev',
    title: 'Personal Goals & Self-development',
    description: 'Reading list, personal growth, values, journaling, and annual reviews.',
    icon: 'Compass',
    color: '#B58333',
    subcategories: [
      { title: 'Reading & Learning', icon: 'Library', description: 'Books, essays, and deep-work topics.' },
    ],
  },
  {
    id: 'cat-social',
    slug: 'social-life-communication',
    title: 'Social Life & Communication',
    description: 'Family, close friends, catch-ups, birthdays, and meaningful connections.',
    icon: 'MessageCircle',
    color: '#4E7A7A',
    subcategories: [
      { title: 'Friends & Family', icon: 'Heart', description: 'Calls, meetups, and important dates.' },
    ],
  },
  {
    id: 'cat-travel',
    slug: 'travel-experiences',
    title: 'Travel & Experiences',
    description: 'Trip itineraries, packing lists, bucket list destinations, and memories.',
    icon: 'Plane',
    color: '#5B7658',
    subcategories: [
      { title: 'Upcoming Trips', icon: 'MapPin', description: 'Bookings, routes, and checklists.' },
    ],
  },
  {
    id: 'cat-content',
    slug: 'content-creation-hobbies',
    title: 'Content Creation & Hobbies',
    description: 'Writing, videos, design, photography, music, and creative pursuits.',
    icon: 'Palette',
    color: '#9C624A',
    subcategories: [
      { title: 'Writing & Media', icon: 'PenTool', description: 'Blog drafts, scripts, and publishing.' },
    ],
  },
];

const seedingLocks = new WeakMap<OcdecDatabase, Promise<void>>();

export async function ensureSeeded(database: OcdecDatabase): Promise<void> {
  const inFlight = seedingLocks.get(database);
  if (inFlight) return inFlight;

  const task = runSeed(database).finally(() => {
    seedingLocks.delete(database);
  });
  seedingLocks.set(database, task);
  return task;
}

async function runSeed(database: OcdecDatabase): Promise<void> {
  const now = new Date().toISOString();

  const existingRoot = await database.lifeNodes.get('node-shivam-root');
  if (existingRoot) return;

  const meta = (id: string) => ({
    id,
    userId: DEFAULT_USER_ID,
    createdAt: now,
    updatedAt: now,
    version: 1,
    deletedAt: null,
    syncStatus: 'synced' as const,
  });

  const nodes: LifeNode[] = [
    {
      ...meta('node-shivam-root'),
      parentId: null,
      kind: 'root',
      title: 'Shivam',
      description: 'Personal Life OS â€” Your Life. Your System. Your Control.',
      icon: 'Sparkles',
      color: '#1C1917',
      shape: 'rounded',
      position: { x: 0, y: 0 },
      isExpanded: true,
      order: 0,
    },
  ];

  const edges: LifeEdge[] = [];

  // Place 11 categories in a spacious radial layout around (0, 0)
  const radiusX = 420;
  const radiusY = 340;
  CORE_CATEGORIES.forEach((cat, idx) => {
    const angle = (idx / CORE_CATEGORIES.length) * Math.PI * 2 - Math.PI / 2;
    const catX = Math.round(Math.cos(angle) * radiusX);
    const catY = Math.round(Math.sin(angle) * radiusY);

    nodes.push({
      ...meta(cat.id),
      parentId: 'node-shivam-root',
      kind: 'category',
      slug: cat.slug,
      title: cat.title,
      description: cat.description,
      icon: cat.icon,
      color: cat.color,
      shape: 'card',
      position: { x: catX, y: catY },
      isExpanded: idx < 3, // Expand first 3 by default so map is clean yet alive
      order: idx,
    });

    edges.push({
      ...meta(`edge-root-${cat.id}`),
      sourceId: 'node-shivam-root',
      targetId: cat.id,
      isHierarchical: true,
    });

    cat.subcategories.forEach((sub, sIdx) => {
      const subAngleOffset = (sIdx - (cat.subcategories.length - 1) / 2) * 0.28;
      const subAngle = angle + subAngleOffset;
      const subRadiusX = radiusX + 260;
      const subRadiusY = radiusY + 220;
      const subId = `${cat.id}-sub-${sIdx + 1}`;

      nodes.push({
        ...meta(subId),
        parentId: cat.id,
        kind: 'subcategory',
        title: sub.title,
        description: sub.description,
        icon: sub.icon,
        color: cat.color,
        shape: 'pill',
        position: {
          x: Math.round(Math.cos(subAngle) * subRadiusX),
          y: Math.round(Math.sin(subAngle) * subRadiusY),
        },
        isExpanded: true,
        order: sIdx,
      });

      edges.push({
        ...meta(`edge-${cat.id}-${subId}`),
        sourceId: cat.id,
        targetId: subId,
        isHierarchical: true,
      });
    });
  });

  // Apply collision-free radial layout to all seeded nodes
  const layoutUpdates = computeRadialLifeMapLayout(nodes);
  const posMap = new Map(layoutUpdates.map((u) => [u.id, u.position]));
  for (const n of nodes) {
    const pos = posMap.get(n.id);
    if (pos) n.position = pos;
  }

  // Add a meaningful cross-link between Projects and Career
  edges.push({
    ...meta('edge-cross-projects-career'),
    sourceId: 'cat-projects',
    targetId: 'cat-career',
    label: 'Portfolio synergy',
    dashed: true,
    isHierarchical: false,
  });

  const settings: AppSettings = {
    id: 'default-settings',
    userId: DEFAULT_USER_ID,
    userName: 'Shivam',
    userTagline: 'Your Life. Your System. Your Control.',
    notificationsEnabled: false,
    googleClientId: '',
    googleConnected: false,
    cloudSyncMode: 'local-only',
    cloudSyncEndpoint: '',
    lastSyncedAt: null,
    dashboardWidgets: DEFAULT_WIDGETS,
  };

  await database.transaction(
    'rw',
    [database.lifeNodes, database.lifeEdges, database.settings],
    async () => {
      await database.lifeNodes.bulkAdd(nodes);
      await database.lifeEdges.bulkAdd(edges);
      await database.settings.put(settings);
    }
  );
}
