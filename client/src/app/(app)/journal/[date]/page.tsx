'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Save,
  Trash2,
  Calendar,
  Eye,
  Edit2,
  Check,
  AlertCircle,
  Plus,
  ListTodo,
  FileText,
  Clock,
} from 'lucide-react';
import { api } from '../../../../lib/api';
import { JournalEntry, JournalTask } from '../../../../types';
import { cn, formatDate, getTodayString, renderSafeMarkdown } from '../../../../lib/utils';
import { Button } from '../../../../components/ui/Button';
import { Input, Textarea } from '../../../../components/ui/Input';
import { Spinner } from '../../../../components/ui/Spinner';
import { Modal } from '../../../../components/ui/Modal';
import { Card } from '../../../../components/ui/Card';
import { useToast } from '../../../../components/ui/Toast';

export default function JournalDateEntryPage() {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const dateStr = (params?.date as string) || '';
  const todayStr = getTodayString();

  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tasks, setTasks] = useState<JournalTask[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);

  const getAdjacentDate = (offset: number) => {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return '';
    const date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    date.setDate(date.getDate() + offset);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const prevDate = getAdjacentDate(-1);
  const nextDate = getAdjacentDate(1);

  const fetchEntry = useCallback(async () => {
    if (!dateStr) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ entry: JournalEntry }>(`/journal/${dateStr}`);
      if (res.entry) {
        setEntry(res.entry);
        setTitle(res.entry.title || '');
        setContent(res.entry.content || '');
        setTasks(res.entry.tasks || []);
      }
    } catch (err: any) {
      if (err.status === 404 || err.code === 'NOT_FOUND') {
        setEntry(null);
        setTitle('');
        setContent('');
        setTasks([]);
      } else {
        setError(err.message || 'Failed to fetch entry');
      }
    } finally {
      setLoading(false);
    }
  }, [dateStr]);

  useEffect(() => {
    fetchEntry();
  }, [fetchEntry]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;

    setAddingTask(true);
    setTaskError(null);
    try {
      const res = await api.post<{ task: JournalTask }>(`/journal/${dateStr}/tasks`, {
        title: trimmed,
      });
      if (res.task) {
        setTasks((prev) => [...prev, res.task]);
        setNewTaskTitle('');
        toast.success('Task added');
        if (!entry) {
          setEntry({
            id: res.task.journal_entry_id,
            user_id: res.task.user_id,
            entry_date: dateStr,
            title: title.trim() || `Journal Entry - ${dateStr}`,
            content,
            tasks: [res.task],
            created_at: res.task.created_at,
            updated_at: res.task.updated_at,
          });
        }
      }
    } catch (err: any) {
      const msg = err.message || 'Failed to add task';
      setTaskError(msg);
      toast.error(msg);
    } finally {
      setAddingTask(false);
    }
  };

  const handleToggleTask = async (taskId: string, currentCompleted: boolean) => {
    const nextCompleted = !currentCompleted;
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, is_completed: nextCompleted } : t))
    );

    try {
      await api.patch(`/journal/tasks/${taskId}/toggle`, {
        is_completed: nextCompleted,
      });
    } catch (err: any) {
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, is_completed: currentCompleted } : t))
      );
      const msg = err.message || 'Failed to update task';
      setTaskError(msg);
      toast.error(msg);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const prevTasks = [...tasks];
    setTasks((prev) => prev.filter((t) => t.id !== taskId));

    try {
      await api.delete(`/journal/tasks/${taskId}`);
      toast.info('Task removed');
    } catch (err: any) {
      setTasks(prevTasks);
      const msg = err.message || 'Failed to delete task';
      setTaskError(msg);
      toast.error(msg);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) {
      const msg = 'Title is required to save a journal entry';
      setError(msg);
      toast.error(msg);
      return;
    }

    setSaving(true);
    setError(null);
    setSaveSuccess(false);

    try {
      const res = await api.put<{ entry: JournalEntry }>(`/journal/${dateStr}`, {
        title: title.trim(),
        content: content,
      });

      setEntry(res.entry);
      setTitle(res.entry.title);
      setContent(res.entry.content);
      if (res.entry.tasks) {
        setTasks(res.entry.tasks);
      }
      setSaveSuccess(true);
      toast.success('Journal entry saved successfully');
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      const msg = err.message || 'Failed to save entry';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/journal/${dateStr}`);
      setShowDeleteModal(false);
      toast.success('Journal entry deleted');
      router.push('/journal');
    } catch (err: any) {
      const msg = err.message || 'Failed to delete entry';
      setError(msg);
      toast.error(msg);
      setDeleting(false);
    }
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const charCount = content.length;
  const completedTasksCount = tasks.filter((t) => t.is_completed).length;
  const taskProgress = tasks.length > 0 ? Math.round((completedTasksCount / tasks.length) * 100) : 0;
  const hasUnsavedChanges = entry
    ? title.trim() !== entry.title || content !== entry.content
    : Boolean(title.trim() || content.trim());

  return (
    <div className="w-full space-y-6">
      {/* Top Header & Date Navigation Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <Link
              href="/journal"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted hover:text-text transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Calendar</span>
            </Link>

            <span
              className={cn(
                'px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border',
                hasUnsavedChanges
                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  : entry
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-surface text-text-muted border-border'
              )}
            >
              {hasUnsavedChanges ? 'Unsaved changes' : entry ? 'Saved' : 'New Entry'}
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-text tracking-tight flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-accent shrink-0" />
            <span>
              {formatDate(dateStr, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </span>
          </h1>
        </div>

        {/* Previous / Today / Next Day Navigation + Top Save Action */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center bg-surface border border-border rounded-lg p-1 gap-1">
            {prevDate && (
              <Link
                href={`/journal/${prevDate}`}
                className="p-1.5 rounded-md text-text-muted hover:text-text hover:bg-surface-hover transition-colors"
                title={`Previous day (${prevDate})`}
                aria-label="Previous day"
              >
                <ChevronLeft className="w-4 h-4" />
              </Link>
            )}
            <span className="text-xs font-semibold text-text px-2.5 select-none">
              {formatDate(dateStr, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
            {dateStr !== todayStr && (
              <Link
                href={`/journal/${todayStr}`}
                className="px-2 py-1 text-[11px] font-semibold text-accent hover:bg-accent/10 rounded-md transition-colors"
              >
                Today
              </Link>
            )}
            {nextDate && (
              <Link
                href={`/journal/${nextDate}`}
                className="p-1.5 rounded-md text-text-muted hover:text-text hover:bg-surface-hover transition-colors"
                title={`Next day (${nextDate})`}
                aria-label="Next day"
              >
                <ChevronRight className="w-4 h-4" />
              </Link>
            )}
          </div>

          {!loading && (
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => handleSave()}
              loading={saving}
              className="hidden sm:inline-flex"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {entry ? 'Update Entry' : 'Save Entry'}
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <Spinner size="lg" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {error && (
            <div className="p-3 bg-surface border border-[#DC2626] rounded-lg text-xs text-[#DC2626] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {saveSuccess && (
            <div className="p-3 bg-surface border border-[#16A34A] rounded-lg text-xs text-[#16A34A] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>Journal entry saved successfully.</span>
            </div>
          )}

          {/* Broad Two-Column Workspace matching Navbar max-w-7xl */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Primary Writing Column (8 cols) */}
            <div className="lg:col-span-8 space-y-5">
              {/* Entry Title Card */}
              <Card className="p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="journal-entry-title"
                    className="text-xs font-semibold text-text-muted uppercase tracking-wider"
                  >
                    Entry Title
                  </label>
                  <span className="text-[11px] text-text-muted font-mono">
                    {title.length}/200
                  </span>
                </div>
                <input
                  id="journal-entry-title"
                  type="text"
                  placeholder="e.g. A day of deep focus, reading, and walking"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  required
                  className="w-full bg-background border border-border rounded-lg px-3.5 py-2.5 text-base sm:text-lg font-semibold text-text placeholder:text-text-muted/60 focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition-all"
                />
              </Card>

              {/* Journal Content Card with Markdown Toggle */}
              <Card className="p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-accent" />
                    <span className="text-xs font-bold text-text uppercase tracking-wider">
                      Journal Content
                    </span>
                    <span className="text-[11px] text-text-muted font-mono ml-1">
                      {wordCount} {wordCount === 1 ? 'word' : 'words'} &bull; {charCount} chars
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1 bg-background border border-border rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode(false)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors',
                        !previewMode
                          ? 'bg-accent text-accent-contrast shadow-2xs'
                          : 'text-text-muted hover:text-text'
                      )}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Write
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode(true)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors',
                        previewMode
                          ? 'bg-accent text-accent-contrast shadow-2xs'
                          : 'text-text-muted hover:text-text'
                      )}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                  </div>
                </div>

                {!previewMode ? (
                  <Textarea
                    placeholder="Write your thoughts, observations, wins, and lessons for today (Markdown supported)..."
                    rows={18}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className="font-mono text-sm leading-relaxed min-h-[24rem] p-3.5"
                  />
                ) : (
                  <div className="min-h-[24rem] p-4 sm:p-5 bg-background border border-border rounded-lg text-sm text-text leading-relaxed">
                    {content ? (
                      <div
                        className="prose dark:prose-invert max-w-none space-y-2"
                        dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(content) }}
                      />
                    ) : (
                      <p className="text-text-muted italic">Nothing to preview yet.</p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-text-muted pt-1">
                  <span>Markdown formatting supported (**bold**, *italic*, lists, headings)</span>
                  {entry?.updated_at && (
                    <span className="hidden sm:inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Updated {new Date(entry.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              </Card>
            </div>

            {/* Right Sidebar Column (4 cols) — Tasks & Actions */}
            <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
              {/* Daily Tasks / Action Items Card */}
              <Card className="p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-md bg-accent/10 text-accent shrink-0">
                      <ListTodo className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-xs font-bold text-text uppercase tracking-wider">
                        Tasks & Action Items
                      </h2>
                      <p className="text-[11px] text-text-muted">
                        Daily checklist for this entry
                      </p>
                    </div>
                  </div>
                  {tasks.length > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-background border border-border text-text shrink-0">
                      {completedTasksCount}/{tasks.length}
                    </span>
                  )}
                </div>

                {tasks.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-text-muted">
                      <span>Completion</span>
                      <span className="font-mono font-semibold text-accent">{taskProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-background border border-border rounded-full overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all duration-300 rounded-full"
                        style={{ width: `${taskProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {taskError && (
                  <div className="p-2.5 bg-background border border-[#DC2626] rounded-md text-xs text-[#DC2626] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{taskError}</span>
                  </div>
                )}

                {/* Task Items List */}
                <div className="space-y-2 max-h-[22rem] overflow-y-auto pr-0.5">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      className={cn(
                        'group flex items-start justify-between gap-2 p-2.5 rounded-lg border transition-all',
                        task.is_completed
                          ? 'bg-background/50 border-border/70 opacity-75'
                          : 'bg-background border-border hover:border-accent/40'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleTask(task.id, task.is_completed)}
                        className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                      >
                        <div
                          className={cn(
                            'w-4.5 h-4.5 mt-0.5 rounded flex items-center justify-center border transition-all shrink-0',
                            task.is_completed
                              ? 'bg-accent border-accent text-accent-contrast'
                              : 'border-border bg-surface hover:border-accent'
                          )}
                        >
                          {task.is_completed && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <span
                          className={cn(
                            'text-xs leading-snug break-words transition-colors',
                            task.is_completed
                              ? 'line-through text-text-muted font-normal'
                              : 'text-text font-medium'
                          )}
                        >
                          {task.title}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task.id)}
                        className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 p-1 text-text-muted hover:text-[#DC2626] transition-opacity shrink-0"
                        title="Delete task"
                        aria-label="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {tasks.length === 0 && (
                    <p className="text-xs text-text-muted italic py-2">
                      No tasks added for this entry yet.
                    </p>
                  )}
                </div>

                {/* Inline Add Task Form */}
                <div className="flex items-center gap-2 pt-2 border-t border-border/70">
                  <Input
                    placeholder="Add a task..."
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTask(e);
                      }
                    }}
                    className="text-base sm:text-xs flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddTask}
                    loading={addingTask}
                    disabled={!newTaskTitle.trim() || addingTask}
                    className="shrink-0 text-xs px-3"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add
                  </Button>
                </div>
              </Card>

              {/* Save / Delete Actions Card */}
              <Card className="p-4 sm:p-5 space-y-3">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={saving}
                  className="w-full justify-center"
                >
                  <Save className="w-4 h-4 mr-1.5" />
                  {entry ? 'Update Entry' : 'Save Entry'}
                </Button>

                {entry && (
                  <Button
                    type="button"
                    variant="danger"
                    size="md"
                    onClick={() => setShowDeleteModal(true)}
                    className="w-full justify-center"
                  >
                    <Trash2 className="w-4 h-4 mr-1.5" />
                    Delete Entry
                  </Button>
                )}
              </Card>
            </div>
          </div>
        </form>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete Journal Entry"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text">
            Are you sure you want to permanently delete your journal entry for{' '}
            <strong className="text-accent">{formatDate(dateStr)}</strong>? This cannot be undone.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDeleteModal(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleDelete}
              loading={deleting}
            >
              Delete Permanently
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
