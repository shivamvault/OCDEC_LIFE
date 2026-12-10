import { format } from 'date-fns';
import { create } from 'zustand';
import type { AppView } from '../types/models';

const getDismissedStorageKey = () => `ocdec_notif_dismissed_${format(new Date(), 'yyyy-MM-dd')}`;

function loadDismissedNotifs(): string[] {
  try {
    const raw = localStorage.getItem(getDismissedStorageKey());
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveDismissedNotifs(ids: string[]): void {
  try {
    localStorage.setItem(getDismissedStorageKey(), JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

export interface NavLocation {
  view: AppView;
  nodeId: string | null;
}

const VALID_VIEWS: AppView[] = [
  'my-day',
  'calendar',
  'life-map',
  'habits',
  'goals',
  'focus',
  'scratch-board',
  'integrations',
  'settings',
  'category',
];

function toRouteHash(view: AppView, nodeId: string | null): string {
  return view === 'category' && nodeId ? `#/category/${encodeURIComponent(nodeId)}` : `#/${view}`;
}

function parseRouteLocation(): NavLocation {
  if (typeof window === 'undefined') return { view: 'my-day', nodeId: null };
  const state = window.history.state as Partial<NavLocation> | null;
  if (state?.view && VALID_VIEWS.includes(state.view)) {
    return { view: state.view, nodeId: state.nodeId ?? null };
  }
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (!hash) return { view: 'my-day', nodeId: null };
  const [seg, param] = hash.split('/');
  if (VALID_VIEWS.includes(seg as AppView)) {
    return {
      view: seg as AppView,
      nodeId: seg === 'category' && param ? decodeURIComponent(param) : null,
    };
  }
  return { view: 'my-day', nodeId: null };
}

interface AppUIState {
  activeView: AppView;
  activeNodeId: string | null;
  navHistory: NavLocation[];
  navForward: NavLocation[];
  selectedTaskId: string | null;
  quickAddOpen: boolean;
  commandPaletteOpen: boolean;
  focusModalOpen: boolean;
  sidebarCollapsed: boolean;
  activeTimerTaskId: string | null;
  timerStartedAt: number | null;
  toastMessage: string | null;
  authUserId: string | null;
  authUserEmail: string | null;
  authModalOpen: boolean;
  notificationDrawerOpen: boolean;
  dismissedNotifIds: string[];

  navigate: (view: AppView, nodeId?: string | null) => void;
  syncFromHistory: (view: AppView, nodeId?: string | null) => void;
  goBack: () => void;
  goForward: () => void;
  openTaskDetail: (taskId: string | null) => void;
  setQuickAddOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setFocusModalOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  startTimer: (taskId: string) => void;
  stopTimerState: () => void;
  showToast: (msg: string) => void;
  setAuthUser: (id: string | null, email: string | null) => void;
  setAuthModalOpen: (open: boolean) => void;
  setNotificationDrawerOpen: (open: boolean) => void;
  dismissNotif: (id: string) => void;
  clearAllNotifs: (ids: string[]) => void;
}

export const useAppStore = create<AppUIState>((set) => {
  const initial = parseRouteLocation();
  if (typeof window !== 'undefined') {
    window.history.replaceState(initial, '', toRouteHash(initial.view, initial.nodeId));
  }

  return {
  activeView: initial.view,
  activeNodeId: initial.nodeId,
  navHistory: [],
  navForward: [],
  selectedTaskId: null,
  quickAddOpen: false,
  commandPaletteOpen: false,
  focusModalOpen: false,
  sidebarCollapsed: false,
  activeTimerTaskId: null,
  timerStartedAt: null,
  toastMessage: null,
  authUserId: null,
  authUserEmail: null,
  authModalOpen: false,
  notificationDrawerOpen: false,
  dismissedNotifIds: loadDismissedNotifs(),

  navigate: (view, nodeId = null) =>
    set((s) => {
      if (s.activeView === view && s.activeNodeId === nodeId) return s;
      if (typeof window !== 'undefined') {
        window.history.pushState({ view, nodeId }, '', toRouteHash(view, nodeId));
      }
      const nextHistory = [...s.navHistory, { view: s.activeView, nodeId: s.activeNodeId }].slice(-50);
      return {
        activeView: view,
        activeNodeId: nodeId,
        navHistory: nextHistory,
        navForward: [],
      };
    }),

  syncFromHistory: (view, nodeId = null) =>
    set((s) => {
      if (s.activeView === view && s.activeNodeId === nodeId) return s;
      return {
        activeView: view,
        activeNodeId: nodeId,
      };
    }),

  goBack: () => {
    if (typeof window !== 'undefined') {
      window.history.back();
      return;
    }
    set((s) => {
      if (s.navHistory.length === 0) return s;
      const prev = s.navHistory[s.navHistory.length - 1];
      return {
        activeView: prev.view,
        activeNodeId: prev.nodeId,
        navHistory: s.navHistory.slice(0, -1),
        navForward: [{ view: s.activeView, nodeId: s.activeNodeId }, ...s.navForward].slice(0, 50),
      };
    });
  },

  goForward: () => {
    if (typeof window !== 'undefined') {
      window.history.forward();
      return;
    }
    set((s) => {
      if (s.navForward.length === 0) return s;
      const next = s.navForward[0];
      return {
        activeView: next.view,
        activeNodeId: next.nodeId,
        navHistory: [...s.navHistory, { view: s.activeView, nodeId: s.activeNodeId }].slice(-50),
        navForward: s.navForward.slice(1),
      };
    });
  },

  openTaskDetail: (taskId) => set({ selectedTaskId: taskId }),
  setQuickAddOpen: (open) => set({ quickAddOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setFocusModalOpen: (open) => set({ focusModalOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  startTimer: (taskId) => set({ activeTimerTaskId: taskId, timerStartedAt: Date.now() }),
  stopTimerState: () => set({ activeTimerTaskId: null, timerStartedAt: null }),
  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      set((s) => (s.toastMessage === msg ? { toastMessage: null } : s));
    }, 3200);
  },

  setAuthUser: (id, email) => set({ authUserId: id, authUserEmail: email }),
  setAuthModalOpen: (open) => set({ authModalOpen: open }),
  setNotificationDrawerOpen: (open) => set({ notificationDrawerOpen: open }),
  dismissNotif: (id) =>
    set((s) => {
      if (s.dismissedNotifIds.includes(id)) return s;
      const next = [...s.dismissedNotifIds, id];
      saveDismissedNotifs(next);
      return { dismissedNotifIds: next };
    }),
  clearAllNotifs: (ids) =>
    set((s) => {
      const next = Array.from(new Set([...s.dismissedNotifIds, ...ids]));
      saveDismissedNotifs(next);
      return { dismissedNotifIds: next };
    }),
  };
});
