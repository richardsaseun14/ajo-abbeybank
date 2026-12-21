import type { MemberDto } from "@ajo/shared";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

/** `items` with the entry at `from` swapped with its neighbour at `to`. A new array. */
function swap<T>(items: T[], from: number, to: number): T[] {
  return items.map((item, i) => (i === from ? items[to]! : i === to ? items[from]! : item));
}

/**
 * Who is paid in which round. The organizer reorders with the arrow buttons
 * (keyboard friendly); everyone else sees the order read-only.
 */
export function PayoutOrderList({
  members,
  meId,
  editable,
  onChange,
  note,
}: {
  members: MemberDto[];
  meId: string;
  editable: boolean;
  onChange: (userIds: string[]) => void;
  /** Right-hand text on each read-only row, e.g. "Round 2" or "Paid out". */
  note?: (member: MemberDto, position: number) => string;
}) {
  const ids = members.map((m) => m.userId);
  const move = (from: number, to: number) => onChange(swap(ids, from, to));

  return (
    <ol className="flex flex-col gap-2">
      {members.map((member, i) => {
        const isMe = member.userId === meId;
        const name = member.displayName;
        return (
          <li
            key={member.userId}
            className={cn(
              "flex items-center gap-3 rounded-[10px] border border-border px-3.5 py-2.5",
              isMe && "border-accent-border bg-accent",
            )}
          >
            <span
              className={cn(
                "money flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold",
                isMe && "bg-primary text-primary-foreground",
              )}
            >
              {i + 1}
            </span>
            <span className="min-w-0 grow font-medium">
              {name}
              {isMe && " (you)"}
            </span>
            {editable ? (
              <span className="flex gap-1.5">
                <ArrowButton
                  label={`Move ${name} up`}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <ChevronUp />
                </ArrowButton>
                <ArrowButton
                  label={`Move ${name} down`}
                  disabled={i === members.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ChevronDown />
                </ArrowButton>
              </span>
            ) : (
              <span className="text-[13px] whitespace-nowrap text-muted-foreground">
                {note ? note(member, i + 1) : `Round ${i + 1}`}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ArrowButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-md border border-input bg-card hover:bg-muted disabled:border-border disabled:bg-muted disabled:text-muted-foreground [&_svg]:size-4"
    >
      {children}
    </button>
  );
}
