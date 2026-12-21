import type { PublicUser } from "@ajo/shared";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

export const ME_KEY = ["me"] as const;

/** The logged-in user, null when logged out, undefined while still checking. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<PublicUser | null> => {
      try {
        return await api<PublicUser>("/auth/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
  });
}
