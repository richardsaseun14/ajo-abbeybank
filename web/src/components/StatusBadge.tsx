import type { CircleStatus, MemberStatus } from "@ajo/shared";
import { Badge, type Tone } from "./ui/badge";

// The design's status colours: green for done or good, amber for waiting on
// someone, blue for forming, red for ended badly, grey for finished or past.
const circle: Record<CircleStatus, [Tone, string]> = {
  forming: ["info", "Forming"],
  active: ["success", "Active"],
  completed: ["neutral", "Completed"],
  cancelled: ["danger", "Cancelled"],
};

const member: Record<MemberStatus, [Tone, string]> = {
  invited: ["warning", "Invited"],
  accepted: ["success", "Accepted"],
  declined: ["danger", "Declined"],
  left: ["neutral", "Left"],
};

const round = {
  open: ["warning", "Open"],
  funded: ["success", "Funded"],
  paid_out: ["success", "Paid out"],
  upcoming: ["neutral", "Upcoming"],
} as const satisfies Record<string, [Tone, string]>;

export function CircleStatusBadge({ status }: { status: CircleStatus }) {
  const [tone, label] = circle[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function MemberStatusBadge({ status }: { status: MemberStatus }) {
  const [tone, label] = member[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function RoundStatusBadge({ status }: { status: keyof typeof round }) {
  const [tone, label] = round[status];
  return <Badge tone={tone}>{label}</Badge>;
}
