import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

export interface PairUser {
  id: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  photoUrl: string | null;
  displayName: string | null;
}

export interface Pair {
  id: string;
  inviteCode: string;
  inviteLink: string;
  anniversaryDate: string | null;
  photoUrl: string | null;
  plantName: string;
  femaleUserId: string | null;
  createdAt: string;
  users: PairUser[];
}

export interface MeResponse {
  user: PairUser & { hidePersonalEvents: boolean };
  pair: Pair | null;
  /** No displayName yet — the router sends the user to /name. */
  needsName: boolean;
  /** No pair, or a pair with only one member so far — the router sends the user to /invite. */
  needsPair: boolean;
}

export function useUpdatePersonalEventPrivacy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (hidePersonalEvents: boolean) =>
      apiFetch<{ user: MeResponse["user"] }>("/api/me", {
        method: "PATCH",
        body: JSON.stringify({ hidePersonalEvents }),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
    },
  });
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/me"),
    retry: false,
  });
}

/**
 * Same as useMe, but polls while the user is solo in a pair — the Invite
 * screen's "waiting for your partner" state has no other way to notice
 * they joined, since nothing pushes that event to the client.
 */
export function useMeWhileWaitingForPartner() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/api/me"),
    retry: false,
    refetchInterval: (query) => (query.state.data?.needsPair ? 4000 : false),
  });
}

/**
 * Sets the user's display name (NameStep). Invalidates `me` so the router's
 * needsName check picks up the change and moves on to /invite or /home.
 */
export function useSetDisplayName() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) =>
      apiFetch<{ user: PairUser }>("/api/me", {
        method: "PATCH",
        body: JSON.stringify({ displayName }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

/** Creates a pair for the current user and returns its invite link/code. */
export function useCreatePair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ pair: Pair }>("/api/pair", { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

/** Joins the pair identified by an invite code entered on the Invite screen. */
export function useJoinPair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inviteCode: string) =>
      apiFetch<{ pair: Pair }>("/api/pair/join", {
        method: "POST",
        body: JSON.stringify({ inviteCode }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function useUpdatePair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: { plantName?: string; anniversaryDate?: string | null; photoUrl?: string | null; femaleUserId?: string | null }) =>
      apiFetch<{ pair: Pair }>("/api/pair", { method: "PATCH", body: JSON.stringify(settings) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me"] });
      queryClient.invalidateQueries({ queryKey: ["growth"] });
    },
  });
}
