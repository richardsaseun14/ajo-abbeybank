import { formatNaira, type CircleDetailDto, type MemberDto, type RoundDto } from "@ajo/shared";
import { ArrowRight, Check, Info, Lock } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PayoutOrderList } from "@/components/PayoutOrderList";
import { RoundStatusBadge } from "@/components/StatusBadge";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { useReleasePayout } from "@/hooks/useCircleActions";
import { formatDate } from "@/lib/format";
import { accepted, DetailsCard, firstName, Panel, SegmentBar } from "./parts";
import { PayShareDialog } from "./PayShareDialog";
import { RoundsTable } from "./RoundsTable";

type ViewProps = { circle: CircleDetailDto; meId: string };

/** A running circle: the current round, who has paid, and the history. */
export function ActiveView({ circle, meId }: ViewProps) {
  const round = circle.rounds.find((r) => r.number === circle.currentRound)!;
  const recipient = circle.members.find((m) => m.userId === round.recipientUserId)!;
  const pot = circle.contributionKobo * circle.memberCount;
  const showRelease = circle.myRole === "organizer" && round.status === "funded";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        <RoundCard circle={circle} round={round} recipient={recipient} meId={meId} pot={pot} />
        {showRelease && (
          <ReleasePanel circle={circle} recipient={recipient} meId={meId} pot={pot} />
        )}
        <ThisRoundTable circle={circle} round={round} meId={meId} />
        <RoundsTable circle={circle} meId={meId} />
      </div>
      <div className="flex flex-col gap-6">
        <Panel
          title="Payout order"
          note={
            <span className="flex items-center gap-1">
              <Lock className="size-3" aria-hidden="true" /> Locked
            </span>
          }
        >
          <PayoutOrderList
            members={accepted(circle)}
            meId={meId}
            editable={false}
            onChange={() => {}}
            note={(_, position) =>
              position < round.number
                ? "Paid out"
                : position === round.number
                  ? "This round"
                  : `Round ${position}`
            }
          />
          <p className="text-xs text-muted-foreground">
            Membership and order were locked when the circle started.
          </p>
        </Panel>
        <DetailsCard circle={circle} meId={meId} />
      </div>
    </div>
  );
}

function RoundCard({
  circle,
  round,
  recipient,
  meId,
  pot,
}: ViewProps & { round: RoundDto; recipient: MemberDto; pot: number }) {
  const [payOpen, setPayOpen] = useState(false);
  const paid = round.contributedUserIds.length;
  const funded = round.status === "funded";
  const isMe = recipient.userId === meId;
  const recipientNote = funded
    ? `${isMe ? "That is you — every" : "Every"} share is in, the pot is ready`
    : isMe
      ? "That is you — you still pay your own share this round"
      : `${firstName(recipient.displayName)} is paid once every share is in`;

  return (
    <Panel
      title={`Round ${round.number} of ${circle.memberCount}`}
      note={<RoundStatusBadge status={round.status} />}
    >
      <SegmentBar
        total={circle.memberCount}
        filled={round.number - 1}
        partial={paid / circle.memberCount}
      />
      <div className="flex items-center gap-3.5 rounded-[10px] border border-accent-border bg-accent p-4">
        <Avatar
          name={recipient.displayName}
          className="size-10 bg-primary text-sm text-primary-foreground"
        />
        <div className="flex flex-col">
          <span className="font-semibold">{recipient.displayName} receives this round</span>
          <span className="text-[13px] text-muted-foreground">{recipientNote}</span>
        </div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">Pot this round</dt>
          <dd className="text-xl font-semibold">
            <Money kobo={pot} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">Contributions in</dt>
          <dd className="money text-xl font-semibold">
            {paid} of {circle.memberCount} paid
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">Expected</dt>
          <dd className="text-xl font-semibold">{formatDate(round.expectedDueDate)}</dd>
          <dd className="text-xs text-muted-foreground">A guide, not a deadline</dd>
        </div>
      </dl>
      {/* Also once funded, so whoever paid last still sees their payment confirmed. */}
      {(round.status === "open" || circle.iPaidThisRound) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-sm text-muted-foreground">
            {circle.iPaidThisRound
              ? "You have paid your share for this round."
              : "You have not paid your share for this round."}
          </p>
          {!circle.iPaidThisRound && (
            <Button
              size="lg"
              // One clean name for screen readers; the amount sits in its own span.
              aria-label={`Pay my share (${formatNaira(circle.contributionKobo)})`}
              onClick={() => setPayOpen(true)}
            >
              Pay my share (<Money kobo={circle.contributionKobo} />)
            </Button>
          )}
        </div>
      )}
      <PayShareDialog circle={circle} open={payOpen} onOpenChange={setPayOpen} />
    </Panel>
  );
}

function ReleasePanel({
  circle,
  recipient,
  meId,
  pot,
}: ViewProps & { recipient: MemberDto; pot: number }) {
  const [open, setOpen] = useState(false);
  const release = useReleasePayout(circle.id, circle.currentRound);
  const name = firstName(recipient.displayName);
  const youNote = recipient.userId === meId ? " — that is you" : "";
  const next =
    circle.currentRound === circle.memberCount
      ? "the circle completes"
      : `round ${circle.currentRound! + 1} opens`;

  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-10 items-center justify-center rounded-full bg-success-fill text-success">
          <Check className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 grow flex-col">
          <h2 className="font-semibold">All {circle.memberCount} contributions are in</h2>
          <p className="text-[13px] text-muted-foreground">
            As organiser you can now release <Money kobo={pot} /> to {recipient.displayName}
            {youNote}.
          </p>
        </div>
        <Button size="lg" onClick={() => setOpen(true)}>
          <ArrowRight aria-hidden="true" />
          Release payout to {name}
        </Button>
      </div>
      <p className="flex items-center gap-2 rounded-lg border border-accent-border bg-accent px-3 py-2.5 text-[13px] text-accent-foreground">
        <Info className="size-4 shrink-0" aria-hidden="true" />
        Releasing moves the pot to the recipient's wallet and {next}. It cannot be undone.
      </p>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Release payout to ${name}?`}
        confirmLabel="Release payout"
        pendingLabel="Releasing..."
        pending={release.isPending}
        error={release.error ? `${release.error.message}. No money moved.` : undefined}
        onConfirm={() => release.mutate(undefined, { onSuccess: () => setOpen(false) })}
      >
        <Money kobo={pot} className="font-semibold text-foreground" /> moves to{" "}
        {recipient.displayName}'s wallet and {next}. This cannot be undone.
      </ConfirmDialog>
    </Card>
  );
}

function ThisRoundTable({ circle, round, meId }: ViewProps & { round: RoundDto }) {
  const position = (p: number) =>
    p < round.number
      ? `received round ${p}`
      : p === round.number
        ? "receives this round"
        : "upcoming";

  return (
    <Card aria-labelledby="this-round" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
        <h2 id="this-round" className="text-lg font-semibold">
          This round
        </h2>
        <span className="text-[13px] text-muted-foreground">
          Everyone must pay before the payout can be released
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-background text-left text-[13px] text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Member</th>
              <th className="px-4 py-2.5 font-semibold">Payout position</th>
              <th className="px-4 py-2.5 font-semibold">Round {round.number}</th>
              <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {accepted(circle).map((m) => {
              const isMe = m.userId === meId;
              const hasPaid = round.contributedUserIds.includes(m.userId);
              return (
                <tr key={m.userId} className="border-t border-border">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <Avatar
                        name={m.displayName}
                        className={isMe ? "bg-primary text-primary-foreground" : undefined}
                      />
                      <span className="flex flex-col">
                        <span className="font-semibold">
                          {m.displayName}
                          {isMe && (
                            <span className="font-normal text-muted-foreground"> (you)</span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground">@{m.username}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {m.payoutPosition} · {position(m.payoutPosition ?? 0)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={hasPaid ? "success" : "warning"}>
                      {hasPaid ? "Paid" : "Unpaid"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">
                    <Money kobo={circle.contributionKobo} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
