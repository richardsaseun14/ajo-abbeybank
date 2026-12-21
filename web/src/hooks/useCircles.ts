import type { CircleDetailDto, CircleListDto, CreateCircleInput } from "@ajo/shared";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { WALLET_KEY, WALLET_TX_KEY } from "./useWallet";

export const CIRCLES_KEY = ["circles"] as const;
export const circleKey = (id: string) => ["circle", id] as const;

export function useCircles() {
  return useQuery({ queryKey: CIRCLES_KEY, queryFn: () => api<CircleListDto>("/circles") });
}

export function useCircle(id: string) {
  return useQuery({
    queryKey: circleKey(id),
    queryFn: () => api<CircleDetailDto>(`/circles/${id}`),
  });
}

/**
 * After any change to a circle: store the new detail if we got one, and mark
 * the list (and, when money moved, the wallet) as stale so they refetch.
 */
export function refreshAfterCircleChange(
  queryClient: QueryClient,
  id: string,
  detail?: CircleDetailDto,
  { moneyMoved = false } = {},
) {
  if (detail) queryClient.setQueryData(circleKey(id), detail);
  else queryClient.removeQueries({ queryKey: circleKey(id) });
  queryClient.invalidateQueries({ queryKey: CIRCLES_KEY });
  if (moneyMoved) {
    queryClient.invalidateQueries({ queryKey: WALLET_KEY });
    queryClient.invalidateQueries({ queryKey: WALLET_TX_KEY });
  }
}

export function useCreateCircle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCircleInput) =>
      api<CircleDetailDto>("/circles", { method: "POST", body: input }),
    onSuccess: (circle) => refreshAfterCircleChange(queryClient, circle.id, circle),
  });
}

/** Accept or decline an invite. Declining returns nothing: the circle is gone from view. */
export function useAnswerInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) =>
      accept
        ? api<CircleDetailDto>(`/circles/${id}/invites/accept`, { method: "POST" })
        : api<undefined>(`/circles/${id}/invites/decline`, { method: "POST" }),
    onSuccess: (detail, { id }) => refreshAfterCircleChange(queryClient, id, detail ?? undefined),
  });
}
