import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

export type TaskStatus = "OPEN" | "IN_PROGRESS" | "DONE";
export type TaskScope = "shared" | "mine";

export interface Task {
  id: string;
  title: string;
  note: string | null;
  status: TaskStatus;
  dueAt: string | null;
  categoryId: string | null;
  assignedToId: string | null;
  /** True iff created unassigned — see useReleaseTask for why this matters. */
  startedFree: boolean;
  createdById: string;
  completedById: string | null;
  completedAt: string | null;
  pairId: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Polls while mounted — tasks are edited from either partner's own device,
 * so nothing else tells this client the list changed underneath it (no
 * push/websocket infra exists yet). 5s keeps both sides converged quickly
 * without hammering the server.
 */
export function useTasks(scope: TaskScope) {
  return useQuery({
    queryKey: ["tasks", scope],
    queryFn: () => apiFetch<{ tasks: Task[] }>(`/api/tasks?scope=${scope}`),
    refetchInterval: 5000,
  });
}

export interface CreateTaskInput {
  title: string;
  note?: string | null;
  assignedToId?: string | null;
  dueAt?: string | null;
  categoryId?: string | null;
}

export interface TaskCategory {
  id: string;
  pairId: string;
  name: string;
  createdAt: string;
}

export function useTaskCategories() {
  return useQuery({ queryKey: ["task-categories"], queryFn: () => apiFetch<{ categories: TaskCategory[] }>("/api/task-categories"), refetchInterval: 5000 });
}

export function useCreateTaskCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => apiFetch<{ category: TaskCategory }>("/api/task-categories", { method: "POST", body: JSON.stringify({ name }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["task-categories"] }),
  });
}

export function useRenameTaskCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => apiFetch<{ category: TaskCategory }>(`/api/task-categories/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["task-categories"] }),
  });
}

export function useDeleteTaskCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/task-categories/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-categories"] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useEditTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...changes }: CreateTaskInput & { id: string }) => apiFetch<{ task: Task }>(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) =>
      apiFetch<{ task: Task }>("/api/tasks", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["growth"] });
    },
  });
}

interface TaskListPage {
  tasks: Task[];
}

interface UpdateTaskStatusInput {
  id: string;
  status: TaskStatus;
  /** Set when advancing a free task — claims it for whoever tapped it. */
  assignedToId?: string;
}

/**
 * Optimistically flips status (and, when claiming a free task, assignee) in
 * every cached scope (a task can show up in both "shared" and "mine") so the
 * tap feels instant; onSettled reconciles with the server, which is what
 * actually owns completedAt/completedById.
 */
export function useUpdateTaskStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, assignedToId }: UpdateTaskStatusInput) =>
      apiFetch<{ task: Task }>(`/api/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify(assignedToId ? { status, assignedToId } : { status }),
      }),
    onMutate: async ({ id, status, assignedToId }) => {
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      const previous = queryClient.getQueriesData<TaskListPage>({ queryKey: ["tasks"] });
      queryClient.setQueriesData<TaskListPage>({ queryKey: ["tasks"] }, (old) =>
        old
          ? {
              tasks: old.tasks.map((t) =>
                t.id === id ? { ...t, status, ...(assignedToId ? { assignedToId } : {}) } : t
              ),
            }
          : old
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      context?.previous.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["growth"] });
    },
  });
}

/**
 * Gives up a task currently assigned to the caller — resets it to OPEN and
 * unassigned so either partner can pick it up again. A deliberate "not
 * doing this" action (long-press → "Отказаться" in Tasks.tsx), separate
 * from the status cycle in useUpdateTaskStatus.
 */
export function useReleaseTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ task: Task }>(`/api/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "OPEN", assignedToId: null }),
      }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      const previous = queryClient.getQueriesData<TaskListPage>({ queryKey: ["tasks"] });
      queryClient.setQueriesData<TaskListPage>({ queryKey: ["tasks"] }, (old) =>
        old
          ? { tasks: old.tasks.map((t) => (t.id === id ? { ...t, status: "OPEN" as const, assignedToId: null } : t)) }
          : old
      );
      return { previous };
    },
    onError: (_err, _id, context) => {
      context?.previous.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}
