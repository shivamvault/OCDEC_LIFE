import { useLiveQuery } from 'dexie-react-hooks';
import { Coffee, Play, RotateCcw, Square, Timer, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { logTaskTime } from '../../db/actions';
import { db } from '../../db/database';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';

function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt && t.status !== 'done').toArray(), []) ?? [];

  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);

  useEffect(() => {
    if (!selectedTaskId && tasks.length > 0) {
      setSelectedTaskId(tasks[0].id);
    }
  }, [tasks, selectedTaskId]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playCompletionChime();
          if (mode === 'focus' && selectedTaskId && sessionStartMs) {
            const elapsed = 25 * 60;
            logTaskTime(selectedTaskId, elapsed, sessionStartMs).then(() => {
              showToast('Pomodoro complete! Logged 25m to task.');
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
  }, [running, mode, selectedTaskId, sessionStartMs, showToast]);

  if (!focusModalOpen) return null;

  const totalSeconds = mode === 'focus' ? 25 * 60 : 5 * 60;
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const progressPct = Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100);

  const switchMode = (next: 'focus' | 'break') => {
    setRunning(false);
    setMode(next);
    setSecondsLeft(next === 'focus' ? 25 * 60 : 5 * 60);
  };

  const handleToggleRun = () => {
    if (!running) {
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

  return (
    <div className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917]">
            <Timer className="w-4 h-4 text-[#B85D38]" />
            Deep Focus Studio
          </div>
          <button
            onClick={() => setFocusModalOpen(false)}
            className="p-1.5 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-2 bg-[#F3EFE9] p-1 rounded-xl">
          <button
            onClick={() => switchMode('focus')}
            className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === 'focus' ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#57534E]'
            }`}
          >
            Focus (25m)
          </button>
          <button
            onClick={() => switchMode('break')}
            className={`py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
              mode === 'break' ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#57534E]'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" />
            Break (5m)
          </button>
        </div>

        {/* Countdown */}
        <div className="py-2 flex flex-col items-center justify-center">
          <div className="relative w-44 h-44 flex items-center justify-center">
            <svg className="w-44 h-44 -rotate-90" viewBox="0 0 180 180">
              <circle cx="90" cy="90" r="78" fill="none" stroke="#F3EFE9" strokeWidth="8" />
              <circle
                cx="90"
                cy="90"
                r="78"
                fill="none"
                stroke={mode === 'focus' ? '#B85D38' : '#4A7856'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 78}
                strokeDashoffset={2 * Math.PI * 78 * (1 - progressPct / 100)}
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <div className="absolute text-center">
              <div className="font-mono-num text-4xl font-semibold text-[#1C1917] tracking-tight">
                {mins}:{secs}
              </div>
              <div className="text-[10px] uppercase tracking-widest text-[#8A8279] mt-1">
                {mode === 'focus' ? 'Deep Focus' : 'Recovery'}
              </div>
            </div>
          </div>
        </div>

        {/* Linked Task */}
        {mode === 'focus' && (
          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">
              Log Focus Time To Task
            </label>
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
            >
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            onClick={handleToggleRun}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
          >
            {running ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {running ? 'Pause' : 'Start Session'}
          </button>

          <button
            onClick={handleFinishEarly}
            title="Stop & log elapsed time"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#57534E] hover:bg-[#FAF8F5]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Log &amp; Reset
          </button>
        </div>
      </div>
    </div>
  );
}
