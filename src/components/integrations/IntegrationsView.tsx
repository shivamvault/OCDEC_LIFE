import { useLiveQuery } from 'dexie-react-hooks';
import { Bell, Calendar, Download, FolderOpen, HardDrive, Plus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import {
  addFileReference,
  createCalendarEvent,
  deleteCalendarEvent,
  deleteFileReference,
} from '../../db/actions';
import { db } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';

export function IntegrationsView() {
  const { showToast } = useAppStore();
  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const events = useLiveQuery(() => db.calendarEvents.filter((e) => !e.deletedAt).toArray(), []) ?? [];
  const files = useLiveQuery(() => db.files.filter((f) => !f.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const [evtTitle, setEvtTitle] = useState('');
  const [evtDate, setEvtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evtTime, setEvtTime] = useState('09:00');
  const [driveName, setDriveName] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [driveCat, setDriveCat] = useState('cat-academics');
  const [gcalToken, setGcalToken] = useState('');
  const [notifNotice, setNotifNotice] = useState<string | null>(null);

  const handleEnableNotifications = async () => {
    if (!('Notification' in window)) {
      showToast('Browser notifications are not supported here');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      if (settings) {
        await db.settings.put({ ...settings, notificationsEnabled: true });
      }
      new Notification('OCDEC - LIFE', {
        body: 'Notifications enabled! You will receive reminders for due tasks.',
      });
      setNotifNotice(null);
      showToast('Browser notifications enabled');
    } else {
      setNotifNotice('Notification permission was denied in your browser settings.');
      showToast('Notification permission denied');
    }
  };

  const handleTestNotification = () => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification("OCDEC Reminder", {
        body: 'Check your My Day priorities in OCDEC - LIFE.',
      });
      setNotifNotice(null);
      showToast('Test notification sent');
    } else {
      setNotifNotice('Please click "Enable Notifications" first and allow permission.');
      showToast('Enable browser notifications first');
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evtTitle.trim()) return;
    await createCalendarEvent({
      title: evtTitle.trim(),
      start: `${evtDate}T${evtTime}:00`,
      end: `${evtDate}T${evtTime.slice(0, 2)}:59:00`,
      source: 'local',
    });
    setEvtTitle('');
    showToast('Calendar event added');
  };

  const handleSyncGoogleCalendarToken = async () => {
    if (!gcalToken.trim()) {
      showToast('Paste a Google OAuth2 access token to fetch live events');
      return;
    }
    try {
      const res = await fetch(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10&singleEvents=true&orderBy=startTime',
        { headers: { Authorization: `Bearer ${gcalToken.trim()}` } }
      );
      if (!res.ok) throw new Error(`Google Calendar API error: ${res.status}`);
      const json = await res.json();
      let imported = 0;
      for (const item of json.items ?? []) {
        if (item.summary && (item.start?.dateTime || item.start?.date)) {
          await createCalendarEvent({
            title: item.summary,
            start: item.start.dateTime ?? `${item.start.date}T09:00:00`,
            end: item.end?.dateTime ?? `${item.end?.date ?? item.start.date}T10:00:00`,
            source: 'google',
            location: item.location,
          });
          imported++;
        }
      }
      showToast(`Imported ${imported} Google Calendar events`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Calendar sync failed');
    }
  };

  const handleExportICS = () => {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OCDEC//Personal Life OS//EN'];
    events.forEach((ev) => {
      const dtStart = ev.start.replace(/[-:]/g, '').slice(0, 15);
      const dtEnd = ev.end.replace(/[-:]/g, '').slice(0, 15);
      lines.push('BEGIN:VEVENT', `UID:${ev.id}`, `DTSTART:${dtStart}`, `DTEND:${dtEnd}`, `SUMMARY:${ev.title}`, 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ocdec-calendar.ics';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported ocdec-calendar.ics');
  };

  const handleImportICS = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('ICS file exceeds 5 MB limit');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.ics')) {
      showToast('Please select a valid .ics calendar file');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result ?? '');
      const summaries = [...text.matchAll(/SUMMARY:(.+)/g)].map((m) => m[1].trim());
      for (const s of summaries.slice(0, 20)) {
        await createCalendarEvent({
          title: s,
          start: `${new Date().toISOString().slice(0, 10)}T12:00:00`,
          end: `${new Date().toISOString().slice(0, 10)}T13:00:00`,
          source: 'google',
        });
      }
      showToast(`Imported ${summaries.length} ICS events`);
    };
    reader.readAsText(file);
  };

  const handleLinkDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveName.trim()) return;
    await addFileReference({
      categoryId: driveCat,
      nodeId: driveCat,
      name: driveName.trim(),
      mimeType: 'application/vnd.google-apps.folder',
      size: 0,
      source: 'gdrive',
      urlOrData: driveUrl.trim() || 'https://drive.google.com',
    });
    setDriveName('');
    setDriveUrl('');
    showToast('Linked Google Drive item');
  };

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif-display text-3xl text-[#1C1917]">Integrations</h1>
        <p className="text-xs text-[#8A8279] mt-0.5">
          Google Calendar, Google Drive files &amp; folders, and Browser Notifications
        </p>
      </div>

      {/* Browser Notifications */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#B58333]/15 text-[#B58333] flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917]">Browser Notifications</h2>
            <p className="text-xs text-[#8A8279]">
              Receive desktop alerts for due tasks and daily habit check-ins.
            </p>
            {notifNotice && (
              <p className="text-[11px] text-[#B85D38] mt-1 font-medium">{notifNotice}</p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleEnableNotifications}
            className="px-3.5 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
          >
            {settings?.notificationsEnabled ? 'Notifications Active' : 'Enable Notifications'}
          </button>
          <button
            onClick={handleTestNotification}
            className="px-3.5 py-2 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#57534E] hover:bg-[#FAF8F5]"
          >
            Send Test Alert
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Google Calendar */}
        <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#43647D]" />
              Google Calendar &amp; ICS Sync
            </h2>
            <div className="flex gap-1.5">
              <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E6E0D6] text-[11px] hover:bg-[#FAF8F5]">
                <Upload className="w-3 h-3" />
                Import .ics
                <input type="file" accept=".ics" className="hidden" onChange={handleImportICS} />
              </label>
              <button
                onClick={handleExportICS}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E6E0D6] text-[11px] hover:bg-[#FAF8F5]"
              >
                <Download className="w-3 h-3" />
                Export .ics
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              value={gcalToken}
              onChange={(e) => setGcalToken(e.target.value)}
              placeholder="Google OAuth Access Token (optional for live sync)"
              className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none"
            />
            <button
              onClick={handleSyncGoogleCalendarToken}
              className="px-3 py-1.5 rounded-xl bg-[#43647D] text-white text-xs font-medium"
            >
              Fetch
            </button>
          </div>

          <form onSubmit={handleAddEvent} className="flex flex-wrap gap-2 pt-1">
            <input
              value={evtTitle}
              onChange={(e) => setEvtTitle(e.target.value)}
              placeholder="Add event..."
              className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none"
            />
            <input
              type="date"
              value={evtDate}
              onChange={(e) => setEvtDate(e.target.value)}
              className="px-2 py-1.5 rounded-xl border border-[#E6E0D6] text-xs"
            />
            <input
              type="time"
              value={evtTime}
              onChange={(e) => setEvtTime(e.target.value)}
              className="px-2 py-1.5 rounded-xl border border-[#E6E0D6] text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {events.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8F5] text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-[#1C1917] truncate">{ev.title}</div>
                  <div className="text-[10px] font-mono-num text-[#8A8279]">
                    {ev.start.slice(0, 16).replace('T', ' ')} · {ev.source}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCalendarEvent(ev.id);
                    showToast('Calendar event removed');
                  }}
                  title="Remove event"
                  className="p-1.5 rounded-lg text-[#8A8279] hover:text-[#A94D4D] hover:bg-[#FAEEEE] shrink-0 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Google Drive */}
        <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#4A7856]" />
            Google Drive Files &amp; Folders
          </h2>

          <form onSubmit={handleLinkDrive} className="space-y-2">
            <input
              value={driveName}
              onChange={(e) => setDriveName(e.target.value)}
              placeholder="File or folder name (e.g. Semester 6 Notes)"
              className="w-full px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none"
            />
            <div className="flex flex-col sm:flex-row gap-2 min-w-0">
              <input
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none"
              />
              <select
                value={driveCat}
                onChange={(e) => setDriveCat(e.target.value)}
                className="w-full sm:w-44 max-w-full px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white truncate"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-xl bg-[#4A7856] text-white text-xs font-medium"
            >
              Link Drive Resource
            </button>
          </form>

          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {files
              .filter((f) => f.source === 'gdrive')
              .map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF8F5] border border-[#EFEAE2]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderOpen className="w-4 h-4 text-[#4A7856] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#1C1917] truncate">{f.name}</p>
                      <p className="text-[10px] text-[#8A8279]">{f.folderPath ?? 'Google Drive'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={f.urlOrData}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[#43647D] hover:underline"
                    >
                      Open →
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteFileReference(f.id);
                        showToast('Drive link removed');
                      }}
                      title="Remove Drive link"
                      className="p-1 rounded-lg text-[#8A8279] hover:text-[#A94D4D] hover:bg-[#FAEEEE] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
}
