import type { WalletDto, WalletTxPage } from "@ajo/shared";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useIdempotencyKey } from "./useIdempotencyKey";

export const WALLET_KEY = ["wallet"] as const;
export const WALLET_TX_KEY = ["walletTransactions"] as const;

export function useWallet() {
  return useQuery({ queryKey: WALLET_KEY, queryFn: () => api<WalletDto>("/wallet") });
}

/** History, 20 at a time. fetchNextPage() loads the next 20 after the last one shown. */
export function useWalletTransactions() {
  return useInfiniteQuery({
    queryKey: WALLET_TX_KEY,
    queryFn: ({ pageParam }) =>
      api<WalletTxPage>(`/wallet/transactions${pageParam ? `?cursor=${pageParam}` : ""}`),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
}

export function useTopUp() {
  const queryClient = useQueryClient();
  const idempotency = useIdempotencyKey();

  return useMutation({
    mutationFn: (amountKobo: number) =>
      api<WalletDto>("/wallet/topups", {
        method: "POST",
        body: { amountKobo },
        idempotencyKey: idempotency.keyFor(`topup:${amountKobo}`),
      }),
    onSuccess: (wallet) => {
      idempotency.reset();
      // The reply says how this top-up went; fetch fresh data for the screens.
      queryClient.setQueryData(WALLET_KEY, wallet);
      queryClient.invalidateQueries({ queryKey: WALLET_TX_KEY });
    },
  });
}
