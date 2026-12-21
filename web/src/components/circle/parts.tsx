import type { CircleDetailDto, MemberDto } from "@ajo/shared";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { MemberStatusBadge } from "@/components/StatusBadge";
import { formatDate, frequencyLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Members who hold or are offered a seat; people who declined or left drop out. */
export const seated = (circle: CircleDetailDto) =>
  circle.members.filter((m) => m.status === "accepted" || m.status === "invited");

export const accepted = (circle: CircleDetailDto) =>
  circle.members.filter((m) => m.status === "accepted");

export const firstName = (name: string) => name.split(" ")[0] ?? name;

/** A card with a heading row: title on the left, an optional note on the right. */
export function Panel({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = `panel-${title.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <Card aria-labelledby={id} className={cn("flex flex-col gap-4 p-6", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {note && <span className="text-[13px] text-muted-foreground">{note}</span>}
      </div>
      {children}
    </Card>
  );
}

/** A progress bar cut into one segment per seat or round. */
export function SegmentBar({
  total,
  filled,
  partial = 0,
}: {
  total: number;
  filled: number;
  partial?: number;
}) {
  return (
    <div className="flex gap-1.5" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="h-1 grow overflow-hidden rounded-full bg-border">
          <span
            className="block h-full rounded-full bg-primary"
            style={{ width: i < filled ? "100%" : i === filled ? `${partial * 100}%` : "0%" }}
          />
        </span>
      ))}
    </div>
  );
}

/** Everyone holding or offered a seat, with their status. */
export function SeatList({ circle, meId }: { circle: CircleDetailDto; meId: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {seated(circle).map((member) => (
        <SeatRow key={member.userId} member={member} isMe={member.userId === meId} />
      ))}
    </ul>
  );
}

function SeatRow({ member, isMe }: { member: MemberDto; isMe: boolean }) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-[10px] border border-border px-3.5 py-3",
        member.status === "invited" && "border-warning-border bg-warning-fill/40",
      )}
    >
      <Avatar
        name={member.displayName}
        className={cn("size-9 text-xs", isMe && "bg-primary text-primary-foreground")}
      />
      <div className="flex min-w-0 grow flex-col">
        <span className="font-semibold">
          {member.displayName}
          {isMe && <span className="font-normal text-muted-foreground"> (you)</span>}
        </span>
        <span className="text-xs text-muted-foreground">
          @{member.username}
          {member.role === "organizer" && " · organiser"}
        </span>
      </div>
      <MemberStatusBadge status={member.status} />
    </li>
  );
}

/** Label and value rows: the side card's facts about the circle. */
export function DetailsCard({ circle, meId }: { circle: CircleDetailDto; meId: string }) {
  const organizer = circle.members.find((m) => m.userId === circle.organizerId);
  const closed = circle.status === "completed" ? circle.rounds.at(-1)?.paidOutAt : null;
  const rows: [string, ReactNode][] = [
    ["Contribution", <Money kobo={circle.contributionKobo} />],
    ["Pot each round", <Money kobo={circle.contributionKobo * circle.memberCount} />],
    ["Frequency", frequencyLabel[circle.frequency]],
    ["Members", `${circle.acceptedCount} of ${circle.memberCount}`],
    [
      "Organiser",
      circle.organizerId === meId ? "You" : (organizer?.displayName ?? circle.organizerName),
    ],
    ...(circle.startedAt ? [["Started", formatDate(circle.startedAt)] as [string, ReactNode]] : []),
    ...(closed ? [["Closed", formatDate(closed)] as [string, ReactNode]] : []),
  ];
  return (
    <Panel title="Circle details">
      <dl className="flex flex-col gap-2.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
