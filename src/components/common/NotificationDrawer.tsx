import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Trash2,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useEffect, useState } from 'react';
import { db } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';

export function NotificationDrawer() {
  const {
    notificationDrawerOpen,
    setNotificationDrawerOpen,
    dismissedNotifIds,
    dismissNotif,
    clearAllNotifs,
    navigate,
    openTaskDetail,
    showToast,
  } = useAppStore();

  const [permState, setPermState] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const tasks =
    useLiveQuery(
      () => db.tasks.filter((t) => !t.deletedAt && t.status !== 'done').toArray(),
      []
    ) ?? [];
  const events =
    useLiveQuery(() => db.calendarEvents.filter((e) => !e.deletedAt).toArray(), []) ?? [];
  const habits =
    useLiveQuery(
      () => db.habits.filter((h) => !h.deletedAt && !h.paused && !h.archived).toArray(),
      []
    ) ?? [];

  useEffect(() => {
    if (!notificationDrawerOpen) return;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermState(Notification.permission);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotificationDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notificationDrawerOpen, setNotificationDrawerOpen]);

  if (!notificationDrawerOpen) return null;

  const today = format(new Date(), 'yyyy-MM-dd');
  const dismissedSet = new Set(dismissedNotifIds);

  const overdueTasks = tasks.filter(
    (t) => t.dueDate && t.dueDate < today && !dismissedSet.has(`overdue-${t.id}`)
  );
  const dueTodayTasks = tasks.filter(
    (t) =>
      (t.dueDate === today || (!t.dueDate && t.startDate === today)) &&
      !dismissedSet.has(`today-${t.id}`)
  );
  const todayEvents = events.filter(
    (e) => e.start.slice(0, 10) === today && !dismissedSet.has(`ev-${e.id}`)
  );
  const pendingHabits = habits.filter((h) => !h.completions?.[today]);
  const showHabitNotif = pendingHabits.length > 0 && !dismissedSet.has('habits-today');

  const allVisibleIds = [
    ...overdueTasks.map((t) => `overdue-${t.id}`),
    ...dueTodayTasks.map((t) => `today-${t.id}`),
    ...todayEvents.map((ev) => `ev-${ev.id}`),
    ...(showHabitNotif ? ['habits-today'] : []),
  ];

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setInlineNotice('Browser notifications are not supported on this device.');
      showToast('Browser notifications are not supported here');
      return;
    }
    const perm = await Notification.requestPermission();
    setPermState(perm);
    if (perm === 'granted') {
      if (settings) {
        await db.settings.put({ ...settings, notificationsEnabled: true });
      }
      setInlineNotice(null);
      new Notification('OCDEC - Personal Life OS', {
        body: 'Desktop reminders are now active!',
      });
      showToast('Browser notifications enabled');
    } else {
      setInlineNotice('Notifications are blocked in your browser site settings.');
      showToast('Notification permission denied');
    }
  };

  const handleSendTest = () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      setInlineNotice(null);
      new Notification('OCDEC Reminder', {
        body: `You have ${dueTodayTasks.length} task(s) due today and ${pendingHabits.length} habit(s) left.`,
      });
      showToast('Test notification sent');
    } else if (permState === 'denied') {
      setInlineNotice('Blocked by browser — click the site lock icon in the address bar to allow Notifications.');
      showToast('Notifications blocked in browser settings');
    } else {
      setInlineNotice('Click "Enable Alerts" first to allow desktop notifications.');
      showToast('Enable desktop alerts first');
    }
  };

  const onClose = () => setNotificationDrawerOpen(false);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        onClick={(e) => e.stopPropagation()}
        className="animate-drawer-in w-full max-w-sm h-full bg-white dark:bg-[#131C19] border-l border-[#E6E0D6] dark:border-white/12 shadow-2xl flex flex-col text-xs"
      >
        <div className="px-5 py-4 border-b border-[#E6E0D6] dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#B85D38] dark:text-[#E2A26E]" />
            <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#FAF8F5]">
              Notifications {allVisibleIds.length > 0 ? `(${allVisibleIds.length})` : ''}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {allVisibleIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearAllNotifs(allVisibleIds);
                  showToast('Cleared all notifications for today');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#8A8279] hover:text-[#1C1917] dark:hover:text-[#FAF8F5] hover:bg-[#FAF8F5] dark:hover:bg-white/10"
              >
                <Trash2 className="w-3 h-3" />
                Clear all
              </button>
            )}
            <button
              type="button"
              aria-label="Close notifications"
              onClick={onClose}
              className="p-1 rounded-lg text-[#8A8279] hover:bg-[#FAF8F5] dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop Alert Controls */}
        <div className="px-5 py-3 bg-[#FAF8F5] dark:bg-white/[0.03] border-b border-[#E6E0D6] dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#6E675F] dark:text-[#A8A29E]">
              Desktop Alerts: {permState === 'granted' ? 'Enabled' : permState === 'denied' ? 'Blocked' : 'Off'}
            </span>
            <div className="flex items-center gap-1.5">
              {permState !== 'granted' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="px-2.5 py-1 rounded-lg bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] text-[11px] font-medium"
                >
                  Enable Alerts
                </button>
              )}
              <button
                type="button"
                onClick={handleSendTest}
                className="px-2.5 py-1 rounded-lg border border-[#E6E0D6] dark:border-white/15 text-[11px] text-[#57534E] dark:text-[#FAF8F5] hover:bg-white dark:hover:bg-white/10"
              >
                Test Alert
              </button>
            </div>
          </div>
          {inlineNotice && (
            <p className="text-[11px] text-[#B85D38] dark:text-[#E2A26E] font-medium">
              {inlineNotice}
            </p>
          )}
        </div>

        {/* Notification Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {overdueTasks.map((t) => (
            <div
              key={`overdue-${t.id}`}
              className="p-3 rounded-xl border border-[#A94D4D]/30 bg-[#A94D4D]/5 flex items-start justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  openTaskDetail(t.id);
                  onClose();
                }}
                className="text-left min-w-0 flex-1"
              >
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#A94D4D] uppercase tracking-wider">
                  <Clock className="w-3 h-3" />
                  Overdue · {t.dueDate}
                </div>
                <div className="font-medium text-[#1C1917] dark:text-[#FAF8F5] mt-0.5 truncate">
                  {t.title}
                </div>
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissNotif(`overdue-${t.id}`)}
                className="p-1 text-[#8A8279] hover:text-[#1C1917] dark:hover:text-[#FAF8F5]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}

          {dueTodayTasks.map((t) => (
            <div
              key={`today-${t.id}`}
              className="p-3 rounded-xl border border-[#E6E0D6] dark:border-white/10 bg-[#FAF8F5] dark:bg-white/[0.04] flex items-start justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  openTaskDetail(t.id);
                  onClose();
                }}
                className="text-left min-w-0 flex-1"
              >
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#B85D38] dark:text-[#E2A26E] uppercase tracking-wider">
                  <CheckCircle2 className="w-3 h-3" />
                  Due Today {t.startTime ? `· ${t.startTime}` : ''}
                </div>
                <div className="font-medium text-[#1C1917] dark:text-[#FAF8F5] mt-0.5 truncate">
                  {t.title}
                </div>
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissNotif(`today-${t.id}`)}
                className="p-1 text-[#8A8279] hover:text-[#1C1917] dark:hover:text-[#FAF8F5]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}

          {todayEvents.map((ev) => (
            <div
              key={`ev-${ev.id}`}
              className="p-3 rounded-xl border border-[#E6E0D6] dark:border-white/10 bg-[#FAF8F5] dark:bg-white/[0.04] flex items-start justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  navigate('calendar');
                  onClose();
                }}
                className="text-left min-w-0 flex-1"
              >
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#43647D] dark:text-[#7FB3D5] uppercase tracking-wider">
                  <Calendar className="w-3 h-3" />
                  Today · {ev.start.slice(11, 16) || 'All day'}
                </div>
                <div className="font-medium text-[#1C1917] dark:text-[#FAF8F5] mt-0.5 truncate">
                  {ev.title}
                </div>
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissNotif(`ev-${ev.id}`)}
                className="p-1 text-[#8A8279] hover:text-[#1C1917] dark:hover:text-[#FAF8F5]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}

          {showHabitNotif && (
            <div className="p-3 rounded-xl border border-[#4A7856]/30 bg-[#4A7856]/8 flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  navigate('habits');
                  onClose();
                }}
                className="text-left min-w-0 flex-1"
              >
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#4A7856] dark:text-[#52B788] uppercase tracking-wider">
                  <Flame className="w-3 h-3" />
                  Habits Pending
                </div>
                <div className="font-medium text-[#1C1917] dark:text-[#FAF8F5] mt-0.5">
                  {pendingHabits.length} habit{pendingHabits.length === 1 ? '' : 's'} left to check in today
                </div>
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissNotif('habits-today')}
                className="p-1 text-[#8A8279] hover:text-[#1C1917] dark:hover:text-[#FAF8F5]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {allVisibleIds.length === 0 && (
            <div className="py-12 text-center text-[#8A8279]">
              You&apos;re all caught up! No pending notifications.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
