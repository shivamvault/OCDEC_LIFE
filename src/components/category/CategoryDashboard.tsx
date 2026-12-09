import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  FileText,
  FolderPlus,
  Paperclip,
  Pin,
  Plus,
  StickyNote,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import {
  addFileReference,
  createGoal,
  createSubcategoryNode,
  createTask,
  deleteFileReference,
  deleteNote,
  saveNote,
  toggleNotePin,
  updateGoal,
  updateTask,
} from '../../db/actions';
import { db } from '../../db/database';
import { calculateProductivityScore } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import { IconRenderer } from '../common/IconRenderer';
import { FinanceTracker } from '../modules/FinanceTracker';

export function CategoryDashboard({ nodeId }: { nodeId: string }) {
  const { navigate, openTaskDetail, showToast } = useAppStore();

  const [newSubTitle, setNewSubTitle] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [driveFileName, setDriveFileName] = useState('');
  const [driveFileUrl, setDriveFileUrl] = useState('');

  const allNodes = useLiveQuery(() => db.lifeNodes.filter((n) => !n.deletedAt).toArray(), []) ?? [];
  const currentNode = allNodes.find((n) => n.id === nodeId);

  // Resolve root categoryId by walking parentId up
  const resolveCategoryId = (id: string): string => {
    const n = allNodes.find((x) => x.id === id);
    if (!n) return id;
    if (n.kind === 'category' || !n.parentId || n.parentId === 'node-shivam-root') return n.id;
    return resolveCategoryId(n.parentId);
  };

  const categoryId = resolveCategoryId(nodeId);
  const childNodes = allNodes.filter((n) => n.parentId === nodeId);
  const parentNode = currentNode?.parentId ? allNodes.find((n) => n.id === currentNode.parentId) : undefined;

  const tasks =
    useLiveQuery(
      () =>
        db.tasks
          .filter((t) => !t.deletedAt && (t.nodeId === nodeId || (currentNode?.kind === 'category' && t.categoryId === nodeId)))
          .toArray(),
      [nodeId, currentNode?.kind]
    ) ?? [];

  const goals =
    useLiveQuery(
      () =>
        db.goals
          .filter((g) => !g.deletedAt && (g.nodeId === nodeId || (currentNode?.kind === 'category' && g.categoryId === nodeId)))
          .toArray(),
      [nodeId, currentNode?.kind]
    ) ?? [];

  const habits =
    useLiveQuery(() => db.habits.filter((h) => !h.deletedAt && h.categoryId === categoryId).toArray(), [categoryId]) ??
    [];

  const notes =
    useLiveQuery(
      () =>
        db.notes
          .filter((n) => !n.deletedAt && (n.nodeId === nodeId || (currentNode?.kind === 'category' && n.categoryId === nodeId)))
          .toArray(),
      [nodeId, currentNode?.kind]
    ) ?? [];

  const files =
    useLiveQuery(
      () =>
        db.files
          .filter((f) => !f.deletedAt && (f.nodeId === nodeId || (currentNode?.kind === 'category' && f.categoryId === nodeId)))
          .toArray(),
      [nodeId, currentNode?.kind]
    ) ?? [];

  if (!currentNode) {
    return (
      <div className="p-8 text-sm text-[#8A8279]">
        Node not found.{' '}
        <button onClick={() => navigate('life-map')} className="text-[#B85D38] underline">
          Return to Life Map
        </button>
      </div>
    );
  }

  const metrics = calculateProductivityScore(tasks, habits, goals, categoryId);

  const handleAddSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubTitle.trim()) return;
    await createSubcategoryNode({
      parentId: currentNode.id,
      title: newSubTitle.trim(),
      color: currentNode.color,
      position: {
        x: currentNode.position.x + 220,
        y: currentNode.position.y + (childNodes.length + 1) * 90,
      },
    });
    setNewSubTitle('');
    showToast('Subcategory added & synced to Life Map');
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await createTask({
      title: newTaskTitle.trim(),
      categoryId,
      nodeId: currentNode.id,
    });
    setNewTaskTitle('');
    showToast('Task added');
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) return;
    await createGoal({
      categoryId,
      nodeId: currentNode.id,
      title: newGoalTitle.trim(),
    });
    setNewGoalTitle('');
    showToast('Goal created');
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    await saveNote({
      categoryId,
      nodeId: currentNode.id,
      title: noteTitle.trim(),
      content: noteContent.trim(),
      pinned: true,
    });
    setNoteTitle('');
    setNoteContent('');
    showToast('Note saved');
  };

  const handleLocalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      await addFileReference({
        categoryId,
        nodeId: currentNode.id,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        source: 'local',
        urlOrData: String(reader.result ?? ''),
      });
      showToast(`Attached "${file.name}" locally`);
    };
    reader.readAsDataURL(file);
  };

  const handleAddDriveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveFileName.trim()) return;
    await addFileReference({
      categoryId,
      nodeId: currentNode.id,
      name: driveFileName.trim(),
      mimeType: 'application/vnd.google-apps.document',
      size: 0,
      source: 'gdrive',
      urlOrData: driveFileUrl.trim() || 'https://drive.google.com',
      folderPath: `/${currentNode.title}`,
    });
    setDriveFileName('');
    setDriveFileUrl('');
    showToast('Google Drive reference linked');
  };

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Breadcrumb & Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[#8A8279]">
            <button
              onClick={() => navigate('life-map')}
              className="inline-flex items-center gap-1 hover:text-[#1C1917]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Life Map
            </button>
            {parentNode && parentNode.kind !== 'root' && (
              <>
                <span>/</span>
                <button
                  onClick={() => navigate('category', parentNode.id)}
                  className="hover:text-[#1C1917]"
                >
                  {parentNode.title}
                </button>
              </>
            )}
            <span>/</span>
            <span className="text-[#1C1917] font-medium">{currentNode.title}</span>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-2xs"
              style={{ backgroundColor: `${currentNode.color}18`, color: currentNode.color }}
            >
              <IconRenderer name={currentNode.icon} className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-serif-display text-3xl text-[#1C1917]">{currentNode.title}</h1>
              {currentNode.description && (
                <p className="text-xs text-[#57534E] mt-0.5">{currentNode.description}</p>
              )}
            </div>
          </div>
        </div>

        {/* Category Progress Pill */}
        <div className="bg-white border border-[#E6E0D6] rounded-2xl px-4 py-3 flex items-center gap-5 shadow-2xs">
          <div>
            <div className="text-[11px] text-[#8A8279]">Area Score</div>
            <div className="font-mono-num text-xl font-semibold text-[#1C1917]">{metrics.score}%</div>
          </div>
          <div className="h-8 w-px bg-[#E6E0D6]" />
          <div>
            <div className="text-[11px] text-[#8A8279]">Tasks Done</div>
            <div className="font-mono-num text-xl font-semibold text-[#4A7856]">
              {tasks.filter((t) => t.status === 'done').length}/{tasks.length}
            </div>
          </div>
        </div>
      </div>

      {/* Nested Subcategories */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1C1917]">
            Nested Subcategories ({childNodes.length})
          </h2>
          <form onSubmit={handleAddSubcategory} className="flex items-center gap-2">
            <input
              value={newSubTitle}
              onChange={(e) => setNewSubTitle(e.target.value)}
              placeholder="New subcategory..."
              className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Add Branch
            </button>
          </form>
        </div>

        {childNodes.length === 0 ? (
          <p className="text-xs text-[#8A8279]">No nested subcategories yet. Add one above or on the Life Map.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {childNodes.map((sub) => (
              <button
                key={sub.id}
                onClick={() => navigate('category', sub.id)}
                className="flex items-center gap-3 p-3 rounded-xl border border-[#E6E0D6] hover:border-[#B85D38]/60 bg-[#FAF8F5]/60 hover:bg-white transition-all text-left"
              >
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${sub.color}18`, color: sub.color }}
                >
                  <IconRenderer name={sub.icon} className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1C1917] truncate">{sub.title}</div>
                  <div className="text-[11px] text-[#8A8279] truncate">
                    {sub.description || 'Open subcategory workspace'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Main 2-Column Workspace: Tasks & Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Tasks */}
        <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1C1917]">Tasks ({tasks.length})</h2>
          </div>

          <form onSubmit={handleAddTask} className="flex gap-2">
            <input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add task in ${currentNode.title}...`}
              className="flex-1 px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {tasks.length === 0 ? (
              <p className="text-xs text-[#8A8279] py-4 text-center">No tasks in this node yet.</p>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-[#FAF8F5] border border-transparent hover:border-[#E6E0D6] transition-all"
                >
                  <button
                    onClick={() => updateTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' })}
                    className="text-[#8A8279] hover:text-[#4A7856]"
                  >
                    {t.status === 'done' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#4A7856]" />
                    ) : (
                      <Circle className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    onClick={() => openTaskDetail(t.id)}
                    className={`flex-1 text-left text-xs truncate ${
                      t.status === 'done' ? 'line-through text-[#A8A29E]' : 'text-[#1C1917] font-medium'
                    }`}
                  >
                    {t.title}
                  </button>
                  {t.dueDate && (
                    <span className="text-[10px] font-mono-num text-[#8A8279]">{t.dueDate}</span>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Goals */}
        <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-1.5">
              <Target className="w-4 h-4 text-[#B58333]" />
              Goals &amp; Milestones ({goals.length})
            </h2>
          </div>

          <form onSubmit={handleAddGoal} className="flex gap-2">
            <input
              value={newGoalTitle}
              onChange={(e) => setNewGoalTitle(e.target.value)}
              placeholder="New goal for this area..."
              className="flex-1 px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          <div className="space-y-3">
            {goals.length === 0 ? (
              <p className="text-xs text-[#8A8279] py-4 text-center">No goals yet.</p>
            ) : (
              goals.map((g) => (
                <div key={g.id} className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1C1917]">{g.title}</span>
                    <span className="text-xs font-mono-num text-[#4A7856]">{g.progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#EAE4DC] overflow-hidden">
                    <div className="h-full bg-[#4A7856]" style={{ width: `${g.progress}%` }} />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={g.progress}
                      onChange={(e) =>
                        updateGoal(g.id, { progress: Number(e.target.value), autoProgress: false })
                      }
                      className="w-full accent-[#4A7856]"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Finance & Budget Ledger when inside Finance category */}
      {categoryId === 'cat-finance' && <FinanceTracker />}

      {/* Notes & Files */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Notes */}
        <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-1.5">
            <StickyNote className="w-4 h-4 text-[#B85D38]" />
            Notes ({notes.length})
          </h2>

          <form onSubmit={handleSaveNote} className="space-y-2">
            <input
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title..."
              className="w-full px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <textarea
              rows={2}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write thoughts, links, or checklists..."
              className="w-full px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
            >
              Save Note
            </button>
          </form>

          <div className="space-y-2 pt-1">
            {notes.map((n) => (
              <div key={n.id} className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                    <Pin className={`w-3 h-3 ${n.pinned ? 'text-[#B85D38]' : 'text-[#A8A29E]'}`} />
                    {n.title}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => toggleNotePin(n.id)}
                      title={n.pinned ? 'Unpin note' : 'Pin note'}
                      className="text-[10px] px-1.5 py-0.5 rounded hover:bg-[#EAE4DC] text-[#57534E]"
                    >
                      {n.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button
                      onClick={() => deleteNote(n.id)}
                      title="Delete note"
                      className="p-1 rounded text-[#8A8279] hover:text-[#A94D4D]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#57534E] mt-1 whitespace-pre-line">{n.content}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Files & Google Drive Links */}
        <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-1.5">
              <Paperclip className="w-4 h-4 text-[#43647D]" />
              Files &amp; Drive Links ({files.length})
            </h2>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#57534E] hover:bg-[#FAF8F5]">
              <Upload className="w-3.5 h-3.5" />
              Attach Local
              <input type="file" className="hidden" onChange={handleLocalFileUpload} />
            </label>
          </div>

          <form onSubmit={handleAddDriveLink} className="flex flex-wrap gap-2">
            <input
              value={driveFileName}
              onChange={(e) => setDriveFileName(e.target.value)}
              placeholder="Google Drive file/folder name..."
              className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <input
              value={driveFileUrl}
              onChange={(e) => setDriveFileUrl(e.target.value)}
              placeholder="Drive URL (optional)"
              className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-[#43647D] text-white text-xs font-medium hover:opacity-90"
            >
              Link Drive
            </button>
          </form>

          <div className="space-y-1.5">
            {files.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-[#43647D] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#1C1917] truncate">{f.name}</p>
                    <p className="text-[10px] text-[#8A8279] uppercase">{f.source}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {f.source === 'gdrive' ? (
                    <a
                      href={f.urlOrData}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[#43647D] hover:underline"
                    >
                      Open
                    </a>
                  ) : (
                    <a
                      href={f.urlOrData}
                      download={f.name}
                      className="text-xs text-[#B85D38] hover:underline"
                    >
                      Download
                    </a>
                  )}
                  <button
                    onClick={() => deleteFileReference(f.id)}
                    title="Remove file"
                    className="p-1 rounded text-[#8A8279] hover:text-[#A94D4D]"
                  >
                    <Trash2 className="w-3 h-3" />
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
