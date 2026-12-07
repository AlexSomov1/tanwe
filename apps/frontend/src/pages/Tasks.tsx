import { useEffect, useRef, useState } from "react";
import { Plus, Check, ChevronDown, ChevronRight, MoreHorizontal, FolderPlus } from "lucide-react";
import { useMe } from "@/hooks/useMe";
import type { PairUser } from "@/hooks/useMe";
import { useTasks, useCreateTask, useUpdateTaskStatus, useReleaseTask, useTaskCategories, useCreateTaskCategory, useRenameTaskCategory, useDeleteTaskCategory, useEditTask, useDeleteTask } from "@/hooks/useTasks";
import type { Task, TaskCategory, TaskScope, TaskStatus } from "@/hooks/useTasks";
import { Avatar } from "@/components/Avatar";
import { BottomSheet } from "@/components/BottomSheet";
import { addDays, dayKey } from "@/lib/dates";

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  OPEN: "IN_PROGRESS",
  IN_PROGRESS: "DONE",
  DONE: "OPEN",
};

type TaskGroupKey = "free" | "assigned" | "inProgress" | "done";
type CollapsedGroups = Record<TaskGroupKey, boolean>;
const TASK_GROUPS_STORAGE_KEY = "rostok:collapsed-task-groups:v1";

function readCollapsedGroups(): CollapsedGroups {
  const defaults = { free: false, assigned: false, inProgress: false, done: false };
  try {
    const saved = JSON.parse(localStorage.getItem(TASK_GROUPS_STORAGE_KEY) ?? "null");
    return {
      free: saved?.free === true,
      assigned: saved?.assigned === true,
      inProgress: saved?.inProgress === true,
      done: saved?.done === true,
    };
  } catch {
    return defaults;
  }
}

function initial(user: Pick<PairUser, "displayName" | "firstName">) {
  return (user.displayName ?? user.firstName).trim().charAt(0).toUpperCase();
}

function daysUntil(dueAt: string) {
  const due = dayKey(dueAt);
  const today = dayKey(new Date());
  return Math.round((+new Date(due + "T12:00:00Z") - +new Date(today + "T12:00:00Z")) / 86_400_000);
}

function formatDueDate(dueAt: string) {
  const diff = daysUntil(dueAt);
  if (diff === 0) return "Сегодня";
  if (diff === 1) return "Завтра";
  if (diff === -1) return "Вчера";
  return new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: "Europe/Moscow" }).format(new Date(dayKey(dueAt) + "T12:00:00Z"));
}

export default function Tasks() {
  const { data: me } = useMe();
  const [scope, setScope] = useState<TaskScope>("shared");
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [actions, setActions] = useState<Task | null>(null);
  const [managingCategories, setManagingCategories] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showOlderDone, setShowOlderDone] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<CollapsedGroups>(readCollapsedGroups);
  const { data, isLoading, isError, refetch } = useTasks(scope);
  const categories = useTaskCategories();
  const updateStatus = useUpdateTaskStatus();
  const releaseTask = useReleaseTask();

  useEffect(() => {
    try { localStorage.setItem(TASK_GROUPS_STORAGE_KEY, JSON.stringify(collapsedGroups)); } catch { /* Storage may be unavailable in the WebView. */ }
  }, [collapsedGroups]);

  const toggleGroup = (key: TaskGroupKey) => {
    setCollapsedGroups(current => ({ ...current, [key]: !current[key] }));
  };

  const toggleOlderDone = () => {
    if (!showOlderDone) setCollapsedGroups(current => ({ ...current, done: false }));
    setShowOlderDone(value => !value);
  };

  if (!me) return null;

  const partner = me.pair?.users.find((u) => u.id !== me.user.id) ?? null;
  const allTasks = data?.tasks ?? [];
  const categoryTasks = allTasks.filter(task => categoryFilter === "all" || (categoryFilter === "none" ? !task.categoryId : task.categoryId === categoryFilter));
  const olderThanWeek = addDays(dayKey(new Date()), -7);
  const oldDone = categoryTasks.filter(task => task.status === "DONE" && task.completedAt && dayKey(task.completedAt) <= olderThanWeek);
  const oldDoneIds = new Set(oldDone.map(task => task.id));
  const tasks = showOlderDone ? categoryTasks : categoryTasks.filter(task => !oldDoneIds.has(task.id));

  const assigneeOf = (task: Task) => {
    if (!task.assignedToId) return null;
    const member = me.pair?.users.find(user => user.id === task.assignedToId);
    if (!member) return null;
    const variant = !me.pair?.femaleUserId ? "unknown" as const : member.id === me.pair.femaleUserId ? "girl" as const : "boy" as const;
    return { label: initial(member), variant };
  };

  const free = tasks.filter((t) => t.status !== "DONE" && !t.assignedToId);
  // Assigned-but-not-started is its own group — lumping it into "В работе"
  // made every task someone merely claimed at creation read as already
  // in progress, which it isn't until its status actually says so.
  const assignedOpen = tasks.filter((t) => t.status === "OPEN" && t.assignedToId);
  const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS" && t.assignedToId);
  const done = tasks.filter((t) => t.status === "DONE");

  // Advancing a free task claims it — otherwise the tap silently changes a
  // status nobody's name is attached to, which is confusing to read back.
  const handleToggle = (task: Task) => {
    updateStatus.mutate({
      id: task.id,
      status: NEXT_STATUS[task.status],
      ...(task.assignedToId ? {} : { assignedToId: me.user.id }),
    });
  };

  const handleSetStatus = (task: Task, status: TaskStatus) => {
    updateStatus.mutate({ id: task.id, status, ...(task.assignedToId ? {} : { assignedToId: me.user.id }) });
    setActions(null);
  };

  const rowProps = (task: Task) => ({
    onActions: () => setActions(task),
    categoryName: categories.data?.categories.find(category => category.id === task.categoryId)?.name,
  });

  return (
    <div className="flex flex-col gap-[18px] px-5 pb-28 pt-6">
      <h1 className="font-display text-[22px] font-bold text-ink">Задачи</h1>

      <div className="flex rounded-[14px] border border-border bg-surface p-1">
        {(["shared", "mine"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setScope(s)}
            className={
              "flex-1 rounded-[11px] py-2.5 text-[13px] font-semibold transition-colors " +
              (scope === s ? "bg-accent text-bg" : "text-ink-muted")
            }
          >
            {s === "shared" ? "Общие" : "Мои"}
          </button>
        ))}
      </div>

      <div className="-mr-5 flex items-center gap-2 overflow-x-auto pr-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Разделы задач">
        <button onClick={() => setCategoryFilter("all")} aria-pressed={categoryFilter === "all"} className={"shrink-0 rounded-full border px-3 py-2 text-xs font-semibold " + (categoryFilter === "all" ? "border-accent bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-ink-muted")}>Все</button>
        {categories.data?.categories.map(category => <button key={category.id} onClick={() => setCategoryFilter(category.id)} aria-pressed={categoryFilter === category.id} className={"shrink-0 rounded-full border px-3 py-2 text-xs font-semibold " + (categoryFilter === category.id ? "border-accent bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-ink-muted")}>{category.name}</button>)}
        <button onClick={() => setCategoryFilter("none")} aria-pressed={categoryFilter === "none"} className={"shrink-0 rounded-full border px-3 py-2 text-xs font-semibold " + (categoryFilter === "none" ? "border-accent bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-ink-muted")}>Без раздела</button>
        <button onClick={() => setManagingCategories(true)} className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-3 py-2 text-xs text-accent"><FolderPlus size={14} />Разделы</button>
      </div>

      {categories.isError && <button onClick={() => categories.refetch()} className="text-left text-xs text-partner">Не удалось загрузить разделы. Повторить</button>}
      {(updateStatus.isError || releaseTask.isError) && <p role="alert" className="text-sm text-partner">{updateStatus.error?.message ?? releaseTask.error?.message}</p>}

      {isLoading && <TaskListSkeleton />}

      {isError && (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-sm text-ink-muted">Не удалось загрузить задачи</p>
          <button onClick={() => refetch()} className="text-sm font-semibold text-accent">
            Повторить
          </button>
        </div>
      )}

      {!isLoading && !isError && tasks.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <p className="max-w-[240px] text-sm text-ink-muted">
            {categoryFilter !== "all" ? "В этом разделе пока нет задач" : scope === "mine" ? "На тебе пока нет задач" : "Пока нет ни одной задачи"}
          </p>
          <button onClick={() => setEditing("new")} className="text-sm font-semibold text-accent">
            Добавить первую
          </button>
        </div>
      )}

      {!isLoading && !isError && tasks.length > 0 && (
        <>
          {free.length > 0 && (
            <TaskGroup label="Свободные" count={free.length} collapsed={collapsedGroups.free} onToggle={() => toggleGroup("free")}>
              {free.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  assignee={null}
                  freeBadge
                  canToggle
                  onToggle={() => handleToggle(task)}
                  {...rowProps(task)}
                />
              ))}
            </TaskGroup>
          )}

          {assignedOpen.length > 0 && (
            <TaskGroup label="Назначено" count={assignedOpen.length} collapsed={collapsedGroups.assigned} onToggle={() => toggleGroup("assigned")}>
              {assignedOpen.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  assignee={assigneeOf(task)}
                  canToggle={task.assignedToId === me.user.id}
                  onToggle={() => handleToggle(task)}
                  canRelease={task.assignedToId === me.user.id && task.startedFree}
                  onRelease={() => releaseTask.mutate(task.id)}
                  {...rowProps(task)}
                />
              ))}
            </TaskGroup>
          )}

          {inProgress.length > 0 && (
            <TaskGroup label="В работе" count={inProgress.length} collapsed={collapsedGroups.inProgress} onToggle={() => toggleGroup("inProgress")}>
              {inProgress.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  assignee={assigneeOf(task)}
                  canToggle={task.assignedToId === me.user.id}
                  onToggle={() => handleToggle(task)}
                  canRelease={task.assignedToId === me.user.id && task.startedFree}
                  onRelease={() => releaseTask.mutate(task.id)}
                  {...rowProps(task)}
                />
              ))}
            </TaskGroup>
          )}

          {done.length > 0 && (
            <TaskGroup label="Готово" count={done.length} collapsed={collapsedGroups.done} onToggle={() => toggleGroup("done")}>
              {done.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  assignee={assigneeOf(task)}
                  canToggle={task.assignedToId === me.user.id}
                  onToggle={() => handleToggle(task)}
                  {...rowProps(task)}
                />
              ))}
            </TaskGroup>
          )}
        </>
      )}

      {!isLoading && !isError && oldDone.length > 0 && <button type="button" onClick={toggleOlderDone} className="self-start text-xs font-semibold text-accent">{showOlderDone ? "Скрыть выполненные старше 7 дней" : `Показать выполненные старше 7 дней (${oldDone.length})`}</button>}

      <button
        onClick={() => setEditing("new")}
        aria-label="Новая задача"
        className="fixed bottom-24 right-5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-accent shadow-[0_8px_20px_rgba(74,222,154,0.35)]"
      >
        <Plus size={22} className="text-bg" strokeWidth={2.4} />
      </button>

      {editing && me.pair && <TaskEditorSheet key={editing === "new" ? "new" : editing.id} task={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} me={me.user} partner={partner} categories={categories.data?.categories ?? []} defaultCategoryId={categoryFilter !== "all" && categoryFilter !== "none" ? categoryFilter : null} />}
      {actions && <TaskActionsSheet task={actions} canToggle={!actions.assignedToId || actions.assignedToId === me.user.id} canRelease={actions.assignedToId === me.user.id && actions.startedFree} onStatus={status => handleSetStatus(actions, status)} onEdit={() => { setEditing(actions); setActions(null); }} onRelease={() => { releaseTask.mutate(actions.id); setActions(null); }} onClose={() => setActions(null)} />}
      {managingCategories && <CategoriesSheet categories={categories.data?.categories ?? []} onClose={() => setManagingCategories(false)} onDeleted={id => { if (categoryFilter === id) setCategoryFilter("all"); }} />}
    </div>
  );
}

function TaskGroup({ label, count, collapsed, onToggle, children }: { label: string; count: number; collapsed: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <button type="button" aria-expanded={!collapsed} onClick={onToggle} className="flex min-h-11 w-full items-center gap-2 text-left">
        <span className="text-xs uppercase tracking-wide text-ink-faint">{label}</span>
        <span className="rounded-full border border-border bg-surface px-[7px] py-px text-[11px] text-ink-faint">
          {count}
        </span>
        {collapsed ? <ChevronRight size={17} className="ml-auto text-ink-faint" /> : <ChevronDown size={17} className="ml-auto text-ink-faint" />}
      </button>
      {!collapsed && <div className="flex flex-col gap-2.5">{children}</div>}
    </section>
  );
}

const LONG_PRESS_MS = 500;

function TaskRow({
  task,
  assignee,
  freeBadge,
  canToggle,
  onToggle,
  canRelease = false,
  onRelease,
  onActions,
  categoryName,
}: {
  task: Task;
  assignee: { label: string; variant: "girl" | "boy" | "unknown" } | null;
  freeBadge?: boolean;
  canToggle: boolean;
  onToggle: () => void;
  canRelease?: boolean;
  onRelease?: () => void;
  onActions: () => void;
  categoryName?: string;
}) {
  const [confirmingRelease, setConfirmingRelease] = useState(false);
  const pressTimer = useRef<number | null>(null);

  const startPress = () => {
    if (!canRelease || pressTimer.current !== null) return;
    pressTimer.current = window.setTimeout(() => setConfirmingRelease(true), LONG_PRESS_MS);
  };
  const cancelPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const isDone = task.status === "DONE";
  return (
    <div
      className={
        "flex items-center gap-3 rounded-2xl border border-border p-3.5 " +
        (isDone ? "bg-surface-hover opacity-60" : "bg-surface")
      }
    >
      <StatusDot status={task.status} onClick={canToggle ? onToggle : undefined} />

      {/* The long-press remains for eligible tasks, with a visible release
          action in the ··· menu while its iPhone behavior is investigated. */}
      <div
        className="flex flex-1 touch-none select-none items-center gap-3"
        style={{ WebkitTouchCallout: "none" }}
        onPointerDown={startPress}
        onPointerUp={cancelPress}
        onPointerLeave={cancelPress}
        onPointerCancel={cancelPress}
        onTouchStart={startPress}
        onTouchEnd={cancelPress}
        onTouchCancel={cancelPress}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => confirmingRelease && setConfirmingRelease(false)}
      >
        <span className="min-w-0 flex-1">
          <span className={"block break-words text-sm text-ink " + (isDone ? "line-through text-ink-muted" : "")}>{task.title}</span>
          {categoryName && <span className="mt-0.5 block text-[11px] text-ink-muted">{categoryName}</span>}
          {!isDone && task.dueAt && daysUntil(task.dueAt) < 0 && <span className="mt-0.5 block text-[11px] font-semibold text-partner">Просрочена · {formatDueDate(task.dueAt)}</span>}
        </span>

        {confirmingRelease ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRelease?.();
              setConfirmingRelease(false);
            }}
            className="shrink-0 rounded-full border border-partner px-3 py-1 text-[11px] font-semibold text-partner"
          >
            Отказаться
          </button>
        ) : (
          <>
            {task.dueAt && (isDone || daysUntil(task.dueAt) >= 0) && (
              <span
                className={
                  "whitespace-nowrap text-[11px] " +
                  (!isDone && daysUntil(task.dueAt) < 0 ? "font-semibold text-ink" : "text-ink-faint")
                }
              >
                {formatDueDate(task.dueAt)}
              </span>
            )}
            {freeBadge && !isDone && (
              <span className="rounded-full border border-dashed border-border px-2.5 py-[3px] text-[11px] text-ink-faint">
                свободно
              </span>
            )}
            {assignee && <Avatar label={assignee.label} variant={assignee.variant} />}
          </>
        )}
      </div>
      <button type="button" onClick={onActions} aria-label={`Действия с задачей «${task.title}»`} className="flex h-10 w-8 shrink-0 items-center justify-center text-ink-muted"><MoreHorizontal size={20} /></button>
    </div>
  );
}

/**
 * Renders as a plain (non-interactive) dot, not a disabled button, when the
 * task belongs to the other partner — only its assignee (or anyone, for a
 * still-free task) may advance the status; enforced again server-side in
 * PATCH /api/tasks/:id so this is UX, not the actual guard.
 */
function StatusDot({ status, onClick }: { status: TaskStatus; onClick?: () => void }) {
  const interactive = Boolean(onClick);
  const Tag = interactive ? "button" : "div";

  if (status === "DONE") {
    return (
      <Tag
        onClick={onClick}
        aria-label="Статус: готово"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
      >
        <span className={"flex h-[22px] w-[22px] items-center justify-center rounded-full bg-accent " + (interactive ? "" : "opacity-70")}><Check size={12} className="text-bg" strokeWidth={3} /></span>
      </Tag>
    );
  }
  if (status === "IN_PROGRESS") {
    return (
      <Tag
        onClick={onClick}
        aria-label="Статус: в работе"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
      >
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-accent"><span className="h-2 w-2 rounded-full bg-accent" /></span>
      </Tag>
    );
  }
  return (
    <Tag
      onClick={onClick}
      aria-label="Статус: открыто"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
    ><span className="h-[22px] w-[22px] rounded-full border-2 border-ink-faint" /></Tag>
  );
}

function TaskListSkeleton() {
  return (
    <div className="flex flex-col gap-2.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[54px] animate-pulse rounded-2xl bg-surface" />
      ))}
    </div>
  );
}

type Assignment = "self" | "partner" | "free";

function TaskEditorSheet({
  task,
  onClose,
  me,
  partner,
  categories,
  defaultCategoryId,
}: {
  task?: Task;
  onClose: () => void;
  me: PairUser;
  partner: PairUser | null;
  categories: TaskCategory[];
  defaultCategoryId: string | null;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [note, setNote] = useState(task?.note ?? "");
  const [assignment, setAssignment] = useState<Assignment>("free");
  const [dueAt, setDueAt] = useState(task?.dueAt ? dayKey(task.dueAt) : "");
  const [categoryId, setCategoryId] = useState(task?.categoryId ?? defaultCategoryId ?? "");
  const createTask = useCreateTask();
  const editTask = useEditTask();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    const changes = { title: trimmed, note: note.trim() || null, dueAt: dueAt || null, categoryId: categoryId || null };
    if (task) editTask.mutate({ id: task.id, ...changes }, { onSuccess: onClose });
    else {
      const assignedToId = assignment === "self" ? me.id : assignment === "partner" ? partner?.id ?? null : null;
      createTask.mutate({ ...changes, assignedToId }, { onSuccess: onClose });
    }
  };

  return (
    <BottomSheet title={task ? "Изменить задачу" : "Новая задача"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex max-h-[75dvh] flex-col gap-[18px] overflow-y-auto">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="task-title" className="text-xs text-ink-faint">
            Название
          </label>
          <input
            id="task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            autoFocus
            className="rounded-xl border-[1.5px] border-accent bg-bg px-3.5 py-3 text-sm text-ink outline-none"
          />
        </div>

        {!task && <div className="flex flex-col gap-2">
          <span className="text-xs text-ink-faint">Кому</span>
          <div className="flex gap-2">
            <AssignmentOption label="Я" active={assignment === "self"} onClick={() => setAssignment("self")} />
            <AssignmentOption
              label="Партнёр"
              active={assignment === "partner"}
              disabled={!partner}
              onClick={() => setAssignment("partner")}
            />
            <AssignmentOption label="Свободно" dashed active={assignment === "free"} onClick={() => setAssignment("free")} />
          </div>
        </div>}

        <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Раздел
          <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none">
            <option value="">Без раздела</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Срок (необязательно)
          <input type="date" value={dueAt} onChange={e => setDueAt(e.target.value)} className="rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none" />
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-ink-faint">Заметка (необязательно)
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={3} className="resize-none rounded-xl border border-border bg-bg px-3.5 py-3 text-sm text-ink outline-none" />
        </label>

        {(createTask.isError || editTask.isError) && <p role="alert" className="text-sm text-partner">{createTask.error?.message ?? editTask.error?.message}</p>}

        <button
          type="submit"
          disabled={!title.trim() || createTask.isPending || editTask.isPending}
          className="rounded-2xl bg-accent py-[15px] text-[15px] font-bold text-bg disabled:opacity-50"
        >
          {createTask.isPending || editTask.isPending ? "Сохраняем…" : task ? "Сохранить" : "Создать задачу"}
        </button>
      </form>
    </BottomSheet>
  );
}

function AssignmentOption({
  label,
  active,
  dashed,
  disabled,
  onClick,
}: {
  label: string;
  active: boolean;
  dashed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={
        "flex-1 rounded-[11px] py-2.5 text-[13px] font-semibold disabled:opacity-40 " +
        (active
          ? "border border-accent bg-accent-soft text-accent-soft-text"
          : `border text-ink-muted ${dashed ? "border-dashed border-border" : "border-border"}`)
      }
    >
      {label}
    </button>
  );
}

function TaskActionsSheet({ task, canToggle, canRelease, onStatus, onEdit, onRelease, onClose }: {
  task: Task;
  canToggle: boolean;
  canRelease: boolean;
  onStatus: (status: TaskStatus) => void;
  onEdit: () => void;
  onRelease: () => void;
  onClose: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteTask = useDeleteTask();
  return <BottomSheet title={task.title} onClose={onClose}>
    <div className="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto text-sm text-ink">
      {task.note && <p className="whitespace-pre-wrap break-words rounded-xl bg-bg p-3 text-ink-body">{task.note}</p>}
      {canToggle && <div className="flex flex-col gap-2"><p className="text-xs text-ink-muted">Статус</p>
        <div className="grid grid-cols-3 gap-2">{([ ["OPEN", "Открыта"], ["IN_PROGRESS", "В работе"], ["DONE", "Готово"] ] as const).map(([status, label]) =>
          <button key={status} type="button" aria-pressed={task.status === status} onClick={() => onStatus(status)} disabled={task.status === status} className={"rounded-xl border px-2 py-3 text-xs font-semibold disabled:opacity-70 " + (task.status === status ? "border-accent bg-accent-soft text-accent-soft-text" : "border-border bg-surface text-ink")}>{label}</button>)}</div>
      </div>}
      {!canToggle && <p className="text-xs text-ink-muted">Статус меняет тот, кому назначена задача.</p>}
      <button type="button" onClick={onEdit} className="rounded-xl border border-border bg-surface p-3 text-left font-semibold">Изменить задачу</button>
      {canRelease && <button type="button" onClick={onRelease} className="rounded-xl border border-border bg-surface p-3 text-left font-semibold">Отказаться от задачи</button>}
      {confirmDelete ? <div className="flex flex-col gap-2 rounded-xl border border-partner p-3"><p>Удалить задачу для обоих партнёров?</p>
        <button type="button" disabled={deleteTask.isPending} onClick={() => deleteTask.mutate(task.id, { onSuccess: onClose })} className="rounded-xl bg-partner px-3 py-3 font-semibold text-bg">{deleteTask.isPending ? "Удаляем…" : "Да, удалить"}</button>
        <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-2 text-ink-muted">Отмена</button>
      </div> : <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-xl border border-partner px-3 py-3 text-left font-semibold text-partner">Удалить задачу</button>}
      {deleteTask.isError && <p role="alert" className="text-partner">{deleteTask.error.message}</p>}
    </div>
  </BottomSheet>;
}

function CategoriesSheet({ categories, onClose, onDeleted }: { categories: TaskCategory[]; onClose: () => void; onDeleted: (id: string) => void }) {
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const create = useCreateTaskCategory();
  const rename = useRenameTaskCategory();
  const remove = useDeleteTaskCategory();
  return <BottomSheet title="Разделы задач" onClose={onClose}>
    <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto text-sm text-ink">
      <p className="text-xs text-ink-muted">Например, «Продукты» или «Уроки». Разделы видны вам обоим.</p>
      <form onSubmit={event => { event.preventDefault(); if (name.trim()) create.mutate(name.trim(), { onSuccess: () => setName("") }); }} className="flex gap-2">
        <input value={name} onChange={event => setName(event.target.value)} maxLength={40} placeholder="Новый раздел" className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 outline-none" />
        <button disabled={!name.trim() || create.isPending} className="rounded-xl bg-accent px-4 font-semibold text-bg disabled:opacity-50">Добавить</button>
      </form>
      {categories.map(category => <div key={category.id} className="rounded-xl border border-border bg-surface p-3">
        {editingId === category.id ? <form onSubmit={event => { event.preventDefault(); if (editingName.trim()) rename.mutate({ id: category.id, name: editingName.trim() }, { onSuccess: () => setEditingId(null) }); }} className="flex gap-2">
          <input autoFocus value={editingName} onChange={event => setEditingName(event.target.value)} maxLength={40} className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-2 py-1.5 outline-none" />
          <button disabled={!editingName.trim() || rename.isPending} className="font-semibold text-accent">Сохранить</button>
        </form> : <div className="flex items-center justify-between gap-2"><span className="min-w-0 break-words font-semibold">{category.name}</span><button type="button" onClick={() => { setEditingId(category.id); setEditingName(category.name); }} className="shrink-0 text-xs text-accent">Изменить</button></div>}
        {confirmDelete === category.id ? <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3"><p className="text-xs text-ink-muted">Задачи останутся, но будут без раздела. Удалить «{category.name}»?</p><div className="flex gap-3"><button type="button" disabled={remove.isPending} onClick={() => remove.mutate(category.id, { onSuccess: () => { onDeleted(category.id); setConfirmDelete(null); } })} className="text-xs font-semibold text-partner">Да, удалить</button><button type="button" onClick={() => setConfirmDelete(null)} className="text-xs text-ink-muted">Отмена</button></div></div> : <button type="button" onClick={() => setConfirmDelete(category.id)} className="mt-2 text-xs text-partner">Удалить раздел</button>}
      </div>)}
      {!categories.length && <p className="text-xs text-ink-muted">Разделов пока нет.</p>}
      {(create.isError || rename.isError || remove.isError) && <p role="alert" className="text-xs text-partner">{create.error?.message ?? rename.error?.message ?? remove.error?.message}</p>}
    </div>
  </BottomSheet>;
}
