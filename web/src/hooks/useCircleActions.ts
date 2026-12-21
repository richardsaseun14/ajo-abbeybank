import type { CircleDetailDto, PublicUserSummary } from "@ajo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { refreshAfterCircleChange } from "./useCircles";
import { useIdempotencyKey } from "./useIdempotencyKey";

/** A change to one circle that replies with the updated circle. */
function useCircleChange<Input>(
  id: string,
  request: (input: Input) => Promise<CircleDetailDto>,
  { moneyMoved = false } = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (detail) => refreshAfterCircleChange(queryClient, id, detail, { moneyMoved }),
  });
}

const post = (path: string) => api<CircleDetailDto>(path, { method: "POST" });

export const useInvite = (id: string) =>
  useCircleChange(id, (usernameOrEmail: string) =>
    api<CircleDetailDto>(`/circles/${id}/invites`, { method: "POST", body: { usernameOrEmail } }),
  );

export const useSavePayoutOrder = (id: string) =>
  useCircleChange(id, (userIds: string[]) =>
    api<CircleDetailDto>(`/circles/${id}/payout-order`, { method: "PUT", body: { userIds } }),
  );

export const useStartCircle = (id: string) =>
  useCircleChange(id, () => post(`/circles/${id}/start`));

export const useCancelCircle = (id: string) =>
  useCircleChange(id, () => post(`/circles/${id}/cancel`));

/** Leaving ends my access, so there is no circle to store: the caller navigates away. */
export function useLeaveCircle(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<undefined>(`/circles/${id}/leave`, { method: "POST" }),
    onSuccess: () => refreshAfterCircleChange(queryClient, id),
  });
}

/**
 * The two actions that move money. Each keeps one Idempotency-Key per round,
 * so a retry after a dropped connection cannot pay or release twice.
 */
function useMoneyAction(id: string, kind: "contributions" | "payout", round: number | null) {
  const queryClient = useQueryClient();
  const idempotency = useIdempotencyKey();
  return useMutation({
    mutationFn: () =>
      api<CircleDetailDto>(`/circles/${id}/rounds/current/${kind}`, {
        method: "POST",
        idempotencyKey: idempotency.keyFor(`${kind}:${id}:${round}`),
      }),
    onSuccess: (detail) => {
      idempotency.reset();
      refreshAfterCircleChange(queryClient, id, detail, { moneyMoved: true });
    },
  });
}

export const usePayShare = (id: string, round: number | null) =>
  useMoneyAction(id, "contributions", round);

export const useReleasePayout = (id: string, round: number | null) =>
  useMoneyAction(id, "payout", round);

/** People to invite: username prefix or exact email, from 2 characters. */
export function useUserSearch(text: string) {
  const q = text.trim().toLowerCase();
  return useQuery({
    queryKey: ["userSearch", q],
    queryFn: () => api<PublicUserSummary[]>(`/users/search?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
    staleTime: 30_000,
  });
}
