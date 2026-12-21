import type { CircleDetailDto } from "@ajo/shared";
import { Search } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useInvite, useUserSearch } from "@/hooks/useCircleActions";
import { seated } from "./parts";

/** Search people by username or exact email, and invite them to a seat. */
export function InviteForm({ circle }: { circle: CircleDetailDto }) {
  const [text, setText] = useState("");
  const search = useUserSearch(text);
  const invite = useInvite(circle.id);
  const taken = new Set(seated(circle).map((m) => m.userId));
  const results = (search.data ?? []).filter((user) => !taken.has(user.id));
  const searching = text.trim().length >= 2;

  const send = (usernameOrEmail: string) =>
    invite.mutate(usernameOrEmail, { onSuccess: () => setText("") });

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="invite-search" className="text-sm font-semibold">
        Invite people
      </label>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          id="invite-search"
          type="search"
          autoComplete="off"
          placeholder="Username or email"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="h-11 w-full rounded-lg border border-input bg-card pr-3.5 pl-10 text-[15px]"
        />
      </div>
      {invite.isError && <Alert>{invite.error.message}</Alert>}
      {searching && (
        <ul aria-label="Search results" className="rounded-[10px] border border-border">
          {search.isPending ? (
            <li className="px-3.5 py-3 text-sm text-muted-foreground">Searching...</li>
          ) : results.length === 0 ? (
            <li className="px-3.5 py-3 text-sm text-muted-foreground">
              No one matches “{text.trim()}”.
            </li>
          ) : (
            results.map((user) => (
              <li
                key={user.id}
                className="flex items-center gap-3 border-t border-border px-3.5 py-2.5 first:border-t-0"
              >
                <Avatar name={user.displayName} className="size-8" />
                <div className="flex grow flex-col">
                  <span className="text-sm font-semibold">{user.displayName}</span>
                  <span className="text-xs text-muted-foreground">@{user.username}</span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Invite ${user.displayName}`}
                  disabled={invite.isPending}
                  onClick={() => send(user.username)}
                >
                  Invite
                </Button>
              </li>
            ))
          )}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Only names and usernames are shown. All {circle.memberCount} seats must be accepted before
        the circle can start.
      </p>
    </div>
  );
}
