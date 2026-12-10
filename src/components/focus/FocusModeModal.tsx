import { useLiveQuery } from 'dexie-react-hooks';
import {
  Coffee,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { logTaskTime } from '../../db/actions';
import { db } from '../../db/database';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';

type FocusLayoutMode = 'modal' | 'fullscreen' | 'floating';

const FOCUS_PRESETS = [15, 25, 45, 60, 90];
const BREAK_PRESETS = [5, 10, 15];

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
    // AudioContext optional in headless environments
  }
}

export function FocusModeModal() {
  const { focusModalOpen, setFocusModalOpen, showToast } = useAppStore();
  const tasks =
    useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt && t.status !== 'done').toArray(), []) ??
    [];

  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [layoutMode, setLayoutMode] = useState<FocusLayoutMode>('modal');

  // Floating position (draggable offset from bottom-right)
  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(null);
  const studioRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedTaskId && tasks.length > 0) {
      setSelectedTaskId(tasks[0].id);
    }
  }, [tasks, selectedTaskId]);

  const activeMinutes = mode === 'focus' ? focusMinutes : breakMinutes;
  const totalSeconds = Math.max(60, activeMinutes * 60);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playCompletionChime();
          if (mode === 'focus' && selectedTaskId && sessionStartMs) {
            logTaskTime(selectedTaskId, totalSeconds, sessionStartMs).then(() => {
              showToast(`Focus complete! Logged ${activeMinutes}m to task.`);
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
  }, [running, mode, selectedTaskId, sessionStartMs, totalSeconds, activeMinutes, showToast]);

  // Sync browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && layoutMode === 'fullscreen') {
        // Keep fullscreen layout inside app if user exited native FS, or stay as is
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [layoutMode]);

  if (!focusModalOpen) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100))
  );
  const selectedTask = tasks.find((t) => t.id === selectedTaskId);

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

  const handleFinishEarly = async () => {
    setRunning(false);
    const spent = totalSeconds - secondsLeft;
    if (mode === 'focus' && selectedTaskId && spent >= 5 && sessionStartMs) {
      await logTaskTime(selectedTaskId, spent, sessionStartMs);
      showToast(`Logged ${formatDuration(spent)} to task`);
    }
    setSecondsLeft(totalSeconds);
  };

  const enterFullscreen = async () => {
    setLayoutMode('fullscreen');
    try {
      if (!document.fullscreenElement) {
        await (studioRef.current ?? document.documentElement).requestFullscreen?.();
      }
    } catch {
      // Fallback to CSS full-viewport overlay if browser blocks requestFullscreen
    }
  };

  const exitFullscreenTo = async (target: FocusLayoutMode) => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore
    }
    setLayoutMode(target);
  };

  const handleClose = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore
    }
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
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: accentHex }}
            />
            <span>{mode === 'focus' ? 'Deep Focus' : 'Break'}</span>
          </div>

          <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
            <button
              onClick={() => setLayoutMode('modal')}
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
            <div>
              <div className="font-mono-num text-2xl font-semibold tracking-tight">
                {mins}:{secs}
              </div>
              {selectedTask && mode === 'focus' && (
                <div className="text-[11px] text-[#A8A29E] truncate max-w-[140px]">
                  {selectedTask.title}
                </div>
              )}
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
                title="Log & Reset"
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
  const ringRadius = isFullscreen ? 114 : 78;
  const ringSize = isFullscreen ? 260 : 184;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <div
      ref={studioRef}
      style={{
        background:
          mode === 'focus'
            ? 'radial-gradient(circle at 50% 25%, rgba(184, 93, 56, 0.24), rgba(20, 18, 16, 0.94) 65%)'
            : 'radial-gradient(circle at 50% 25%, rgba(74, 120, 86, 0.24), rgba(20, 18, 16, 0.94) 65%)',
      }}
      className={`fixed inset-0 z-50 backdrop-blur-md flex items-center justify-center ${
        isFullscreen ? 'p-6 sm:p-10' : 'p-4'
      }`}
    >
      <div
        className={`animate-modal-pop text-[#FAF8F5] border border-white/12 shadow-2xl transition-all ${
          isFullscreen
            ? 'w-full max-w-2xl rounded-3xl bg-[#191613]/80 backdrop-blur-xl p-8 sm:p-10 space-y-7'
            : 'w-full max-w-md rounded-3xl bg-[#191613]/92 backdrop-blur-xl p-6 space-y-5'
        }`}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#FAF8F5]">
            <Timer className="w-4 h-4" style={{ color: accentHex }} />
            <span>Deep Focus Studio</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => exitFullscreenTo('floating')}
              title="Float mini timer"
              className="p-1.5 rounded-lg text-[#A8A29E] hover:text-white hover:bg-white/10 transition-colors"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => (isFullscreen ? exitFullscreenTo('modal') : enterFullscreen())}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              className="p-1.5 rounded-lg text-[#A8A29E] hover:text-white hover:bg-white/10 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={handleClose}
              title="Close"
              className="p-1.5 rounded-lg text-[#A8A29E] hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-2 bg-white/[0.06] p-1 rounded-xl border border-white/8">
          <button
            onClick={() => switchMode('focus')}
            className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === 'focus'
                ? 'bg-white text-[#1C1917] shadow-xs'
                : 'text-[#C7BFB4] hover:text-white'
            }`}
          >
            Focus ({focusMinutes}m)
          </button>
          <button
            onClick={() => switchMode('break')}
            className={`py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
              mode === 'break'
                ? 'bg-white text-[#1C1917] shadow-xs'
                : 'text-[#C7BFB4] hover:text-white'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" />
            Break ({breakMinutes}m)
          </button>
        </div>

        {/* Duration Manager (Presets + Custom Minutes) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.04] border border-white/8 rounded-2xl px-3 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {presets.map((p) => (
              <button
                key={p}
                disabled={running}
                onClick={() => applyMinutes(p)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-num transition-colors disabled:opacity-45 ${
                  activeMinutes === p
                    ? 'bg-white text-[#1C1917] font-semibold'
                    : 'text-[#C7BFB4] hover:bg-white/10 hover:text-white'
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
              title="-5 minutes"
              className="p-1 rounded-lg bg-white/8 hover:bg-white/14 text-[#E6E0D6] disabled:opacity-40"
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
              aria-label="Custom duration in minutes"
              className="w-12 text-center py-0.5 rounded-lg bg-white/10 border border-white/12 text-xs font-mono-num text-white outline-none focus:border-[#D97757] disabled:opacity-50"
            />
            <button
              disabled={running}
              onClick={() => applyMinutes(activeMinutes + 5)}
              title="+5 minutes"
              className="p-1 rounded-lg bg-white/8 hover:bg-white/14 text-[#E6E0D6] disabled:opacity-40"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Countdown Ring */}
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
                stroke="rgba(255,255,255,0.09)"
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
            <div className="absolute text-center">
              <div
                className={`font-mono-num font-semibold text-[#FAF8F5] tracking-tight ${
                  isFullscreen ? 'text-6xl' : 'text-4xl'
                }`}
              >
                {mins}:{secs}
              </div>
              <div className="text-[10px] uppercase tracking-widest text-[#A8A29E] mt-1.5">
                {mode === 'focus' ? 'Deep Focus' : 'Recovery'}
              </div>
            </div>
          </div>
        </div>

        {/* Linked Task */}
        {mode === 'focus' && (
          <div>
            <label className="block text-[11px] font-medium text-[#A8A29E] mb-1.5">
              Log Focus Time To Task
            </label>
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-white/12 text-xs bg-white/[0.06] text-[#FAF8F5] outline-none focus:border-[#D97757]"
            >
              {tasks.length === 0 ? (
                <option value="" className="bg-[#1C1917]">
                  No active tasks (timer only)
                </option>
              ) : (
                tasks.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#1C1917]">
                    {t.title}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            onClick={handleToggleRun}
            style={{ backgroundColor: accentHex }}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs font-semibold hover:opacity-92 transition-opacity shadow-lg"
          >
            {running ? (
              <Square className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            {running ? 'Pause' : 'Start Session'}
          </button>

          <button
            onClick={handleFinishEarly}
            title="Stop & log elapsed time"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-white/14 bg-white/[0.05] text-xs font-medium text-[#E6E0D6] hover:bg-white/10 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Log &amp; Reset
          </button>
        </div>
      </div>
    </div>
  );
}
