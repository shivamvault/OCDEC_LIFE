import { useLiveQuery } from 'dexie-react-hooks';
import { format, subDays } from 'date-fns';
import {
  Award,
  Coffee,
  Flame,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  Sprout,
  Square,
  Timer,
  Trees,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { logTaskTime, recordFocusSession } from '../../db/actions';
import { db } from '../../db/database';
import {
  fetchLiveLeaderboard,
  publishFocusStatsToLeaderboard,
  subscribeLiveLeaderboard,
  type LeaderboardEntry,
} from '../../services/cloudSync';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { TreeSpecies } from '../../types/models';

type FocusLayoutMode = 'modal' | 'fullscreen' | 'floating';
type FocusTab = 'timer' | 'forest' | 'leaderboard';

const FOCUS_PRESETS = [15, 25, 45, 60, 90];
const BREAK_PRESETS = [5, 10, 15];

const TREE_SPECIES: Array<{
  id: TreeSpecies;
  label: string;
  canopy: string;
  accent: string;
}> = [
  { id: 'oak', label: 'Oak', canopy: '#4A7856', accent: '#6CA17A' },
  { id: 'pine', label: 'Pine', canopy: '#2F684E', accent: '#4C9172' },
  { id: 'cherry', label: 'Cherry', canopy: '#D47B92', accent: '#F2A7BA' },
  { id: 'bonsai', label: 'Bonsai', canopy: '#688B58', accent: '#8FB57D' },
  { id: 'cedar', label: 'Cedar', canopy: '#3F766C', accent: '#62A397' },
];

const BENCHMARK_PEERS = [
  { id: 'peer-shivam', name: 'Shivam_Ocdec', minutes: 1275, trees: 42, streak: 17 },
  { id: 'peer-1', name: 'Aarav M.', minutes: 620, trees: 21, streak: 9 },
  { id: 'peer-2', name: 'Diya K.', minutes: 450, trees: 16, streak: 6 },
  { id: 'peer-3', name: 'Kabir R.', minutes: 285, trees: 10, streak: 4 },
  { id: 'peer-4', name: 'Meera S.', minutes: 150, trees: 5, streak: 2 },
];

function TreeSvg({
  species,
  stage,
  withered = false,
  size = 64,
}: {
  species: TreeSpecies;
  stage: 0 | 1 | 2 | 3; // 0: seed, 1: sprout, 2: young, 3: full tree
  withered?: boolean;
  size?: number;
}) {
  const palette = TREE_SPECIES.find((s) => s.id === species) ?? TREE_SPECIES[0];
  const canopy = withered ? '#78716C' : palette.canopy;
  const accent = withered ? '#A8A29E' : palette.accent;
  const trunk = withered ? '#57534E' : '#7C5A3C';

  return (
    <svg width={size} height={size} viewBox="0 0 80 80" className="shrink-0">
      {/* Ground */}
      <ellipse cx="40" cy="70" rx="22" ry="4.5" fill="rgba(138,130,121,0.22)" />
      {stage === 0 && (
        <ellipse cx="40" cy="65" rx="5" ry="7" fill="#A67C52" />
      )}
      {stage === 1 && (
        <g>
          <path d="M40 68 V52" stroke={trunk} strokeWidth="3" strokeLinecap="round" />
          <path d="M40 55 C33 49 28 50 28 55 C32 58 37 58 40 55Z" fill={canopy} />
          <path d="M40 52 C47 46 52 47 52 52 C48 55 43 55 40 52Z" fill={accent} />
        </g>
      )}
      {stage === 2 && (
        <g>
          <path d="M40 68 V42" stroke={trunk} strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="40" cy="36" r="14" fill={canopy} />
          <circle cx="34" cy="32" r="9" fill={accent} opacity="0.65" />
        </g>
      )}
      {stage === 3 && (
        <g>
          <path d="M40 69 V38" stroke={trunk} strokeWidth="6" strokeLinecap="round" />
          <path d="M40 50 L31 42 M40 46 L49 39" stroke={trunk} strokeWidth="3" strokeLinecap="round" />
          {species === 'pine' || species === 'cedar' ? (
            <>
              <polygon points="40,12 20,38 60,38" fill={accent} />
              <polygon points="40,22 16,52 64,52" fill={canopy} />
            </>
          ) : (
            <>
              <circle cx="28" cy="36" r="13" fill={canopy} />
              <circle cx="52" cy="36" r="13" fill={canopy} />
              <circle cx="40" cy="24" r="16" fill={canopy} />
              <circle cx="35" cy="21" r="10" fill={accent} opacity="0.6" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // AudioContext optional
  }
}

export function FocusModeModal({ embedded = false }: { embedded?: boolean }) {
  const { activeView, focusModalOpen, setFocusModalOpen, navigate, showToast, authUserId } =
    useAppStore();
  const tasks =
    useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt && t.status !== 'done').toArray(), []) ??
    [];
  const focusSessions =
    useLiveQuery(
      () => db.focusSessions.filter((s) => !s.deletedAt).reverse().sortBy('endedAt'),
      []
    ) ?? [];
  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);

  const [tab, setTab] = useState<FocusTab>('timer');
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [species, setSpecies] = useState<TreeSpecies>('oak');
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [layoutMode, setLayoutMode] = useState<FocusLayoutMode>('modal');
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [liveRows, setLiveRows] = useState<LeaderboardEntry[]>([]);
  const [isLiveBoard, setIsLiveBoard] = useState(false);

  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(null);
  const studioRef = useRef<HTMLDivElement | null>(null);
  const toggleRunRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!selectedTaskId && tasks.length > 0) {
      setSelectedTaskId(tasks[0].id);
    }
  }, [tasks, selectedTaskId]);

  const activeMinutes = mode === 'focus' ? focusMinutes : breakMinutes;
  const totalSeconds = Math.max(60, activeMinutes * 60);
  const selectedTask = tasks.find((t) => t.id === selectedTaskId);
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playCompletionChime();
          const startMs = sessionStartMs ?? Date.now() - totalSeconds * 1000;
          if (mode === 'focus') {
            if (selectedTaskId) {
              logTaskTime(selectedTaskId, totalSeconds, startMs).catch(() => undefined);
            }
            recordFocusSession({
              taskId: selectedTaskId || undefined,
              taskTitle: selectedTask?.title,
              species,
              durationMinutes: activeMinutes,
              completed: true,
              dateStr: format(new Date(), 'yyyy-MM-dd'),
              startedAtMs: startMs,
            }).then(() => {
              showToast(`Tree grown! Logged ${activeMinutes}m to your Forest.`);
            });
          } else {
            showToast('Break complete! Ready for next focus block.');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [
    running,
    mode,
    selectedTaskId,
    selectedTask?.title,
    species,
    sessionStartMs,
    totalSeconds,
    activeMinutes,
    showToast,
  ]);

  // Compute Forest stats & streak
  const forestStats = useMemo(() => {
    const healthy = focusSessions.filter((s) => s.completed);
    const totalMinutes = healthy.reduce((sum, s) => sum + s.durationMinutes, 0);
    const daySet = new Set(healthy.map((s) => s.dateStr));
    let streak = 0;
    let cursor = daySet.has(todayStr) ? new Date() : subDays(new Date(), 1);
    while (daySet.has(format(cursor, 'yyyy-MM-dd'))) {
      streak++;
      cursor = subDays(cursor, 1);
    }
    return {
      healthyCount: healthy.length,
      witheredCount: focusSessions.length - healthy.length,
      totalMinutes,
      streak,
    };
  }, [focusSessions, todayStr]);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setIsLiveBoard(false);
      return;
    }
    let cancelled = false;
    const load = () => {
      fetchLiveLeaderboard()
        .then((rows) => {
          if (!cancelled) {
            setLiveRows(rows);
            setIsLiveBoard(true);
          }
        })
        .catch(() => {
          if (!cancelled) setIsLiveBoard(false);
        });
    };
    load();
    const unsub = subscribeLiveLeaderboard(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!authUserId || !isSupabaseConfigured()) return;
    publishFocusStatsToLeaderboard({
      userId: authUserId,
      displayName: settings?.userName ?? 'OCDEC User',
      avatarUrl: localStorage.getItem('ocdec_profile_avatar'),
      totalMinutes: forestStats.totalMinutes,
      treesGrown: forestStats.healthyCount,
      streakDays: forestStats.streak,
    }).catch(() => undefined);
  }, [authUserId, settings?.userName, forestStats.totalMinutes, forestStats.healthyCount, forestStats.streak]);

  const leaderboardEntries = useMemo(() => {
    const featured = BENCHMARK_PEERS[0];
    if (isLiveBoard && liveRows.length > 0) {
      const mapped = liveRows.map((r) => ({
        id: r.user_id,
        name: r.user_id === authUserId ? `${r.display_name} (You)` : r.display_name,
        minutes: r.total_minutes,
        trees: r.trees_grown,
        streak: r.streak_days,
        isMe: r.user_id === authUserId,
      }));
      const hasFeatured = mapped.some(
        (m) => m.name.replace(' (You)', '').toLowerCase() === featured.name.toLowerCase()
      );
      if (!hasFeatured) {
        mapped.push({ ...featured, isMe: false });
      }
      return mapped.sort((a, b) => b.minutes - a.minutes || b.trees - a.trees);
    }
    const me = {
      id: 'me',
      name: `${settings?.userName ?? 'User'} (You)`,
      minutes: forestStats.totalMinutes,
      trees: forestStats.healthyCount,
      streak: forestStats.streak,
      isMe: true,
    };
    return [
      me,
      ...BENCHMARK_PEERS.map((p) => ({ ...p, isMe: false })),
    ].sort((a, b) => b.minutes - a.minutes || b.trees - a.trees);
  }, [isLiveBoard, liveRows, authUserId, settings?.userName, forestStats]);

  // Update OS-level Document Picture-in-Picture window when active
  useEffect(() => {
    if (!pipWindow || pipWindow.closed) return;
    const minsStr = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const secsStr = String(secondsLeft % 60).padStart(2, '0');
    const pct = Math.min(100, Math.max(0, Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100)));

    const timeEl = pipWindow.document.getElementById('ocdec-pip-time');
    const barEl = pipWindow.document.getElementById('ocdec-pip-bar');
    const btnEl = pipWindow.document.getElementById('ocdec-pip-toggle');
    const taskEl = pipWindow.document.getElementById('ocdec-pip-task');
    if (timeEl) timeEl.textContent = `${minsStr}:${secsStr}`;
    if (barEl) barEl.style.width = `${pct}%`;
    if (btnEl) btnEl.textContent = running ? 'Pause' : 'Start';
    if (taskEl) taskEl.textContent = selectedTask?.title ?? (mode === 'focus' ? 'Deep Focus' : 'Break');
  }, [pipWindow, secondsLeft, totalSeconds, running, selectedTask?.title, mode]);

  const isMainView = embedded && activeView === 'focus';
  const showFloating = layoutMode === 'floating';
  if (!isMainView && !focusModalOpen && !showFloating) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100))
  );
  const treeStage: 0 | 1 | 2 | 3 =
    progressPct >= 85 ? 3 : progressPct >= 50 ? 2 : progressPct >= 15 ? 1 : 0;

  const applyMinutes = (nextMins: number) => {
    const clamped = Math.max(1, Math.min(180, Math.round(nextMins)));
    if (mode === 'focus') setFocusMinutes(clamped);
    else setBreakMinutes(clamped);
    if (!running) {
      setSecondsLeft(clamped * 60);
    }
  };

  const switchMode = (next: 'focus' | 'break') => {
    setRunning(false);
    setMode(next);
    setSecondsLeft((next === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const handleToggleRun = () => {
    if (!running) {
      if (secondsLeft === 0) setSecondsLeft(totalSeconds);
      setSessionStartMs(Date.now());
      setRunning(true);
    } else {
      setRunning(false);
    }
  };
  toggleRunRef.current = handleToggleRun;

  const handleFinishEarly = async () => {
    const spent = totalSeconds - secondsLeft;
    setRunning(false);
    if (mode === 'focus' && spent >= 5 && sessionStartMs) {
      if (selectedTaskId) {
        await logTaskTime(selectedTaskId, spent, sessionStartMs);
      }
      if (spent < totalSeconds) {
        await recordFocusSession({
          taskId: selectedTaskId || undefined,
          taskTitle: selectedTask?.title,
          species,
          durationMinutes: Math.max(1, Math.round(spent / 60)),
          completed: false,
          dateStr: todayStr,
          startedAtMs: sessionStartMs,
        });
        showToast(`Logged ${formatDuration(spent)} (withered tree recorded)`);
      }
    }
    setSecondsLeft(totalSeconds);
  };

  const enterFloatingOverAllApps = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch {
      // ignore
    }

    const docPip = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;

    if (docPip) {
      try {
        const win = await docPip.requestWindow({ width: 310, height: 168 });
        win.document.body.innerHTML = `
          <div style="font-family:system-ui,-apple-system,sans-serif;background:#191613;color:#FAF8F5;height:100vh;margin:0;padding:14px 16px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <span style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#A8A29E;">OCDEC Forest Focus</span>
              <button id="ocdec-pip-expand" style="background:rgba(255,255,255,0.1);color:#FAF8F5;border:none;border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer;">Studio</button>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div>
                <div id="ocdec-pip-time" style="font-size:32px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1;">${mins}:${secs}</div>
                <div id="ocdec-pip-task" style="font-size:11px;color:#C7BFB4;margin-top:4px;max-width:170px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${selectedTask?.title ?? 'Deep Focus'}</div>
              </div>
              <button id="ocdec-pip-toggle" style="background:#D97757;color:#fff;border:none;border-radius:10px;padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;">${running ? 'Pause' : 'Start'}</button>
            </div>
            <div style="height:4px;border-radius:99px;background:rgba(255,255,255,0.12);overflow:hidden;">
              <div id="ocdec-pip-bar" style="height:100%;width:${progressPct}%;background:#D97757;transition:width 0.4s;"></div>
            </div>
          </div>
        `;
        win.document.body.style.margin = '0';
        win.document.getElementById('ocdec-pip-toggle')?.addEventListener('click', () => {
          toggleRunRef.current();
        });
        win.document.getElementById('ocdec-pip-expand')?.addEventListener('click', () => {
          win.close();
          setPipWindow(null);
          setLayoutMode('modal');
        });
        win.addEventListener('pagehide', () => {
          setPipWindow(null);
        });
        setPipWindow(win);
        setLayoutMode('floating');
        if (isMainView) navigate('my-day');
        showToast('Floating over all windows (Picture-in-Picture)');
        return;
      } catch {
        // Fall through to in-app floating widget
      }
    }
    setLayoutMode('floating');
    if (isMainView) navigate('my-day');
  };

  const enterFullscreen = async () => {
    setLayoutMode('fullscreen');
    try {
      if (!document.fullscreenElement) {
        await (studioRef.current ?? document.documentElement).requestFullscreen?.();
      }
    } catch {
      // Fallback to CSS full-viewport overlay
    }
  };

  const exitFullscreenTo = async (target: FocusLayoutMode) => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch {
      // Ignore
    }
    setLayoutMode(target);
  };

  const handleClose = async () => {
    try {
      if (pipWindow && !pipWindow.closed) pipWindow.close();
      if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch {
      // Ignore
    }
    setPipWindow(null);
    setLayoutMode('modal');
    setFocusModalOpen(false);
  };

  const startFloatingDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const card = e.currentTarget.closest('[data-floating-card]') as HTMLElement | null;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    const onMove = (ev: PointerEvent) => {
      const nextX = Math.max(12, Math.min(window.innerWidth - rect.width - 12, ev.clientX - offsetX));
      const nextY = Math.max(12, Math.min(window.innerHeight - rect.height - 12, ev.clientY - offsetY));
      setFloatPos({ x: nextX, y: nextY });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const accentHex = mode === 'focus' ? '#D97757' : '#5F9A6E';

  // ================= FLOATING MINI WINDOW =================
  if (layoutMode === 'floating') {
    // When OS-level Document PiP window is open, render only that single window
    if (pipWindow && !pipWindow.closed) {
      return null;
    }
    return (
      <div
        data-floating-card
        style={
          floatPos
            ? { left: `${floatPos.x}px`, top: `${floatPos.y}px` }
            : { right: '20px', bottom: '20px' }
        }
        className="fixed z-50 w-72 rounded-2xl bg-[#181512]/95 backdrop-blur-md text-[#FAF8F5] border border-white/12 shadow-2xl overflow-hidden animate-modal-pop"
      >
        <div
          onPointerDown={startFloatingDrag}
          className="px-3.5 py-2 bg-white/[0.04] border-b border-white/10 flex items-center justify-between cursor-grab active:cursor-grabbing select-none"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E6E0D6]">
            <GripHorizontal className="w-3.5 h-3.5 text-[#8A8279]" />
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accentHex }} />
            <span>{pipWindow ? 'Floating (All Apps)' : 'Forest Focus'}</span>
          </div>

          <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
            <button
              onClick={() => {
                if (pipWindow && !pipWindow.closed) pipWindow.close();
                setPipWindow(null);
                setLayoutMode('modal');
                navigate('focus');
              }}
              title="Expand Focus Studio"
              className="p-1 rounded-md text-[#A8A29E] hover:text-white hover:bg-white/10 transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
            <button
              onClick={handleClose}
              title="Close Focus"
              className="p-1 rounded-md text-[#A8A29E] hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TreeSvg species={species} stage={treeStage} size={36} />
              <div>
                <div className="font-mono-num text-2xl font-semibold tracking-tight leading-none">
                  {mins}:{secs}
                </div>
                {selectedTask && mode === 'focus' && (
                  <div className="text-[11px] text-[#A8A29E] truncate max-w-[115px] mt-1">
                    {selectedTask.title}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleToggleRun}
                style={{ backgroundColor: accentHex }}
                className="p-2 rounded-xl text-white hover:opacity-90 transition-opacity"
                title={running ? 'Pause' : 'Start'}
              >
                {running ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
              </button>
              <button
                onClick={handleFinishEarly}
                title="Stop & Reset"
                className="p-2 rounded-xl bg-white/8 hover:bg-white/14 text-[#E6E0D6] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="h-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%`, backgroundColor: accentHex }}
            />
          </div>
        </div>
      </div>
    );
  }

  // ================= MODAL & FULLSCREEN STUDIO =================
  const isFullscreen = layoutMode === 'fullscreen';
  const presets = mode === 'focus' ? FOCUS_PRESETS : BREAK_PRESETS;
  const ringRadius = isFullscreen ? 114 : 76;
  const ringSize = isFullscreen ? 260 : 180;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <div
      ref={studioRef}
      style={
        isFullscreen
          ? {
              background:
                'radial-gradient(circle at 50% 20%, rgba(74, 120, 86, 0.25), rgba(20, 18, 16, 0.96) 68%)',
            }
          : isMainView
            ? undefined
            : {
                background:
                  'radial-gradient(circle at 50% 20%, rgba(74, 120, 86, 0.25), rgba(20, 18, 16, 0.95) 68%)',
              }
      }
      className={
        isMainView && !isFullscreen
          ? 'h-full w-full overflow-y-auto flex items-center justify-center p-5 sm:p-8'
          : `fixed inset-0 z-50 backdrop-blur-md flex items-center justify-center ${
              isFullscreen ? 'p-6 sm:p-10' : 'p-4'
            }`
      }
    >
      <div
        className={`animate-modal-pop border transition-all ${
          isFullscreen
            ? 'w-full max-w-2xl rounded-3xl bg-[#191613]/85 text-[#FAF8F5] border-white/12 shadow-2xl backdrop-blur-xl p-8 sm:p-10 space-y-6 max-h-[92vh] overflow-y-auto'
            : isMainView
              ? 'w-full max-w-xl rounded-3xl bg-white dark:bg-[#131C19]/90 text-[#1C1917] dark:text-[#FAF8F5] border-[#E6E0D6] dark:border-white/12 shadow-sm dark:shadow-2xl backdrop-blur-xl p-6 sm:p-7 space-y-5'
              : 'w-full max-w-lg rounded-3xl bg-[#191613]/94 text-[#FAF8F5] border-white/12 shadow-2xl backdrop-blur-xl p-6 space-y-4 max-h-[92vh] overflow-y-auto'
        }`}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Trees className="w-4 h-4 text-[#4A7856] dark:text-[#5F9A6E]" />
            <span>Forest Focus Studio</span>
            <span className="text-[10px] font-mono-num px-2 py-0.5 rounded-full bg-[#F3EFE9] dark:bg-white/8 text-[#57534E] dark:text-[#C7BFB4]">
              {forestStats.healthyCount} trees · {forestStats.streak}d streak
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={enterFloatingOverAllApps}
              title="Float over all apps (Picture-in-Picture)"
              className="p-1.5 rounded-lg text-[#8A8279] hover:text-[#1C1917] dark:hover:text-white hover:bg-[#F3EFE9] dark:hover:bg-white/10 transition-colors"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => (isFullscreen ? exitFullscreenTo('modal') : enterFullscreen())}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              className="p-1.5 rounded-lg text-[#8A8279] hover:text-[#1C1917] dark:hover:text-white hover:bg-[#F3EFE9] dark:hover:bg-white/10 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            {!isMainView && (
              <button
                onClick={handleClose}
                title="Close"
                className="p-1.5 rounded-lg text-[#8A8279] hover:text-[#1C1917] dark:hover:text-white hover:bg-[#F3EFE9] dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Studio Tabs: Timer | My Forest | Leaderboard */}
        <div className="grid grid-cols-3 gap-1 bg-[#F3EFE9] dark:bg-white/[0.06] p-1 rounded-xl border border-[#E6E0D6] dark:border-white/8 text-xs">
          <button
            onClick={() => setTab('timer')}
            className={`py-1.5 rounded-lg font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'timer'
                ? 'bg-[#1C1917] text-white dark:bg-white dark:text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] dark:text-[#C7BFB4] hover:text-[#1C1917] dark:hover:text-white'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            Timer
          </button>
          <button
            onClick={() => setTab('forest')}
            className={`py-1.5 rounded-lg font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'forest'
                ? 'bg-[#1C1917] text-white dark:bg-white dark:text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] dark:text-[#C7BFB4] hover:text-[#1C1917] dark:hover:text-white'
            }`}
          >
            <Sprout className="w-3.5 h-3.5" />
            My Forest ({forestStats.healthyCount})
          </button>
          <button
            onClick={() => setTab('leaderboard')}
            className={`py-1.5 rounded-lg font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'leaderboard'
                ? 'bg-[#1C1917] text-white dark:bg-white dark:text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] dark:text-[#C7BFB4] hover:text-[#1C1917] dark:hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            Leaderboard
          </button>
        </div>

        {/* ================= TAB 1: TIMER ================= */}
        {tab === 'timer' && (
          <>
            <div className="grid grid-cols-2 gap-2 bg-[#F3EFE9] dark:bg-white/[0.05] p-1 rounded-xl border border-[#E6E0D6] dark:border-white/8">
              <button
                onClick={() => switchMode('focus')}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  mode === 'focus'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#57534E] dark:text-[#C7BFB4] hover:text-[#1C1917] dark:hover:text-white'
                }`}
              >
                Plant Tree ({focusMinutes}m)
              </button>
              <button
                onClick={() => switchMode('break')}
                className={`py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                  mode === 'break'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#57534E] dark:text-[#C7BFB4] hover:text-[#1C1917] dark:hover:text-white'
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                Break ({breakMinutes}m)
              </button>
            </div>

            {/* Duration Presets & Custom Input */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF8F5] dark:bg-white/[0.04] border border-[#E6E0D6] dark:border-white/8 rounded-2xl px-3 py-2">
              <div className="flex flex-wrap items-center gap-1">
                {presets.map((p) => (
                  <button
                    key={p}
                    disabled={running}
                    onClick={() => applyMinutes(p)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono-num transition-colors disabled:opacity-45 ${
                      activeMinutes === p
                        ? 'bg-[#1C1917] text-white dark:bg-white dark:text-[#1C1917] font-semibold'
                        : 'text-[#57534E] dark:text-[#C7BFB4] hover:bg-[#EAE4DC] dark:hover:bg-white/10'
                    }`}
                  >
                    {p}m
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  disabled={running}
                  onClick={() => applyMinutes(activeMinutes - 5)}
                  className="p-1 rounded-lg bg-[#EAE4DC]/70 dark:bg-white/8 hover:bg-[#EAE4DC] dark:hover:bg-white/14 text-[#1C1917] dark:text-[#E6E0D6] disabled:opacity-40"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={running}
                  value={activeMinutes}
                  onChange={(e) => applyMinutes(Number(e.target.value) || 1)}
                  className="w-12 text-center py-0.5 rounded-lg bg-white dark:bg-white/10 border border-[#E6E0D6] dark:border-white/12 text-xs font-mono-num text-[#1C1917] dark:text-white outline-none disabled:opacity-50"
                />
                <button
                  disabled={running}
                  onClick={() => applyMinutes(activeMinutes + 5)}
                  className="p-1 rounded-lg bg-[#EAE4DC]/70 dark:bg-white/8 hover:bg-[#EAE4DC] dark:hover:bg-white/14 text-[#1C1917] dark:text-[#E6E0D6] disabled:opacity-40"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Tree Species Selector */}
            {mode === 'focus' && (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] text-[#8A8279]">Tree Species</span>
                <div className="flex flex-wrap gap-1.5">
                  {TREE_SPECIES.map((sp) => (
                    <button
                      key={sp.id}
                      disabled={running}
                      onClick={() => setSpecies(sp.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors disabled:opacity-50 ${
                        species === sp.id
                          ? 'bg-[#1C1917] text-white border-[#1C1917] dark:bg-white/15 dark:border-white/40 dark:text-white font-medium'
                          : 'bg-[#FAF8F5] dark:bg-white/[0.03] border-[#E6E0D6] dark:border-white/8 text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-white'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Growing Tree + Countdown Ring */}
            <div className="py-1 flex flex-col items-center justify-center">
              <div
                style={{ width: `${ringSize}px`, height: `${ringSize}px` }}
                className="relative flex items-center justify-center"
              >
                <svg
                  className="-rotate-90"
                  width={ringSize}
                  height={ringSize}
                  viewBox={`0 0 ${ringSize} ${ringSize}`}
                >
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(138,130,121,0.22)"
                    strokeWidth={isFullscreen ? 10 : 8}
                  />
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringRadius}
                    fill="none"
                    stroke={accentHex}
                    strokeWidth={isFullscreen ? 10 : 8}
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringCircumference * (1 - progressPct / 100)}
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <div className="absolute flex flex-col items-center text-center">
                  {mode === 'focus' && (
                    <TreeSvg
                      species={species}
                      stage={treeStage}
                      size={isFullscreen ? 72 : 48}
                    />
                  )}
                  <div
                    className={`font-mono-num font-semibold tracking-tight leading-none mt-1 ${
                      isFullscreen ? 'text-5xl text-[#FAF8F5]' : 'text-3xl text-[#1C1917] dark:text-[#FAF8F5]'
                    }`}
                  >
                    {mins}:{secs}
                  </div>
                </div>
              </div>
            </div>

            {mode === 'focus' && (
              <div>
                <select
                  value={selectedTaskId}
                  onChange={(e) => setSelectedTaskId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/12 text-xs bg-[#FAF8F5] dark:bg-white/[0.06] text-[#1C1917] dark:text-[#FAF8F5] outline-none"
                >
                  {tasks.length === 0 ? (
                    <option value="">No active tasks (tree &amp; timer only)</option>
                  ) : (
                    tasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                onClick={handleToggleRun}
                style={{ backgroundColor: accentHex }}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs font-semibold hover:opacity-92 transition-opacity shadow-sm"
              >
                {running ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {running ? 'Pause' : 'Plant & Start'}
              </button>

              <button
                onClick={handleFinishEarly}
                title="Stop early (records withered tree) & log elapsed time"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E6E0D6] dark:border-white/14 bg-[#FAF8F5] dark:bg-white/[0.05] text-xs font-medium text-[#57534E] dark:text-[#E6E0D6] hover:bg-[#F3EFE9] dark:hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Stop &amp; Log
              </button>
            </div>
          </>
        )}

        {/* ================= TAB 2: MY FOREST ================= */}
        {tab === 'forest' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl bg-[#FAF8F5] dark:bg-white/[0.05] border border-[#E6E0D6] dark:border-white/8 p-3">
                <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">Trees Grown</div>
                <div className="font-mono-num text-xl font-semibold text-[#4A7856] dark:text-[#5F9A6E] mt-0.5">
                  {forestStats.healthyCount}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAF8F5] dark:bg-white/[0.05] border border-[#E6E0D6] dark:border-white/8 p-3">
                <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">Focus Time</div>
                <div className="font-mono-num text-xl font-semibold text-[#1C1917] dark:text-white mt-0.5">
                  {forestStats.totalMinutes}m
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAF8F5] dark:bg-white/[0.05] border border-[#E6E0D6] dark:border-white/8 p-3">
                <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">Streak</div>
                <div className="font-mono-num text-xl font-semibold text-[#B85D38] dark:text-[#D97757] mt-0.5 flex items-center justify-center gap-1">
                  <Flame className="w-4 h-4" />
                  {forestStats.streak}d
                </div>
              </div>
            </div>

            {focusSessions.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#8A8279] space-y-2">
                <Sprout className="w-8 h-8 mx-auto text-[#4A7856] dark:text-[#5F9A6E] opacity-70" />
                <p>Complete a focus session to plant your first tree.</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
                {focusSessions.map((s) => (
                  <div
                    key={s.id}
                    title={`${s.species} (${s.durationMinutes}m) · ${s.dateStr}${
                      s.taskTitle ? ` · ${s.taskTitle}` : ''
                    }`}
                    className="rounded-xl bg-[#FAF8F5] dark:bg-white/[0.04] border border-[#E6E0D6] dark:border-white/8 p-2.5 flex flex-col items-center text-center"
                  >
                    <TreeSvg species={s.species} stage={3} withered={!s.completed} size={44} />
                    <span className="text-[11px] font-mono-num text-[#1C1917] dark:text-white mt-1">
                      {s.durationMinutes}m
                    </span>
                    <span className="text-[9px] text-[#8A8279] truncate w-full">
                      {s.dateStr}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: LEADERBOARD ================= */}
        {tab === 'leaderboard' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#8A8279] bg-[#FAF8F5] dark:bg-white/[0.04] border border-[#E6E0D6] dark:border-white/8 rounded-xl px-3 py-2 flex items-center justify-between">
              <span>Ranked by total focus minutes &amp; trees grown</span>
              <span className="text-[10px] text-[#4A7856] dark:text-[#5F9A6E]">
                {isLiveBoard ? 'Live Real-Time' : 'Local + Benchmark Peers'}
              </span>
            </div>

            <div className="space-y-1.5">
              {leaderboardEntries.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                    entry.isMe
                      ? 'bg-[#B85D38]/10 border-[#B85D38]/40 text-[#1C1917] dark:bg-[#D97757]/15 dark:border-[#D97757]/50 dark:text-white'
                      : 'bg-[#FAF8F5] dark:bg-white/[0.04] border-[#E6E0D6] dark:border-white/8 text-[#57534E] dark:text-[#E6E0D6]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-center font-mono-num text-xs font-semibold text-[#8A8279]">
                      {idx === 0 ? <Award className="w-4 h-4 text-[#B58333] dark:text-[#E6B84C] mx-auto" /> : `#${idx + 1}`}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{entry.name}</div>
                      <div className="text-[10px] text-[#8A8279]">
                        {entry.trees} trees · {entry.streak}d streak
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-num text-xs font-semibold text-[#4A7856] dark:text-[#5F9A6E] shrink-0">
                    {entry.minutes}m
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
