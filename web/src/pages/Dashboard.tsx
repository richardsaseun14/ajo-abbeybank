import type { CircleSummaryDto } from "@ajo/shared";
import { ArrowRight, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { NewCircleDialog } from "@/components/NewCircleDialog";
import { PageHeader } from "@/components/PageHeader";
import { PageMessage } from "@/components/PageMessage";
import { StatCard } from "@/components/StatCard";
import { CircleStatusBadge } from "@/components/StatusBadge";
import { TopUpDialog } from "@/components/TopUpDialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { useAnswerInvite, useCircles } from "@/hooks/useCircles";
import { useMe } from "@/hooks/useMe";
import { useWallet } from "@/hooks/useWallet";
import { frequencyLabel } from "@/lib/format";

const owesThisRound = (c: CircleSummaryDto) =>
  c.status === "active" && c.currentRoundStatus === "open" && !c.iPaidThisRound;

/** The active circle whose payout to me comes soonest. */
function nextPayout(circles: CircleSummaryDto[]) {
  const waiting = circles.filter(
    (c) =>
      c.status === "active" &&
      c.myPayoutPosition !== null &&
      c.currentRound !== null &&
      c.myPayoutPosition >= c.currentRound,
  );
  const roundsAway = (c: CircleSummaryDto) => c.myPayoutPosition! - c.currentRound!;
  return waiting.toSorted((a, b) => roundsAway(a) - roundsAway(b))[0];
}

export function DashboardPage() {
  const me = useMe().data;
  const wallet = useWallet();
  const circles = useCircles();
  const [newCircleOpen, setNewCircleOpen] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);

  if (wallet.isPending || circles.isPending)
    return <PageMessage>Loading your dashboard...</PageMessage>;
  if (wallet.isError || circles.isError) {
    return (
      <PageMessage
        onRetry={() => {
          void wallet.refetch();
          void circles.refetch();
        }}
      >
        We could not load your dashboard.
      </PageMessage>
    );
  }

  const due = circles.data.circles.find(owesThisRound);
  const payout = nextPayout(circles.data.circles);
  const { invites } = circles.data;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        subtitle={me && `${me.displayName} · @${me.username}`}
        action={
          <Button size="lg" onClick={() => setNewCircleOpen(true)}>
            <Plus aria-hidden="true" />
            New circle
          </Button>
        }
      />

      <div className="flex flex-wrap gap-5">
        <StatCard
          label="Wallet balance"
          kobo={wallet.data.balanceKobo}
          footnote="Simulated wallet — no real payments"
          corner={
            <Button variant="link" size="sm" onClick={() => setTopUpOpen(true)}>
              Top up
            </Button>
          }
        />
        {due && (
          <StatCard
            label="Due now"
            tone="warning"
            kobo={due.contributionKobo}
            footnote={`${due.name} · round ${due.currentRound} of ${due.memberCount}`}
            action={
              <Button asChild variant="secondary" size="sm">
                <Link to={`/circles/${due.id}`}>Pay my share</Link>
              </Button>
            }
          />
        )}
      </div>
      {payout && (
        // In a row like the cards above: StatCard's flex basis is a width, not a height.
        <div className="flex">
          <StatCard
            label="Your next payout"
            kobo={payout.contributionKobo * payout.memberCount}
            footnote={`${payout.name} · you receive in round ${payout.myPayoutPosition}`}
          />
        </div>
      )}

      {invites.length > 0 && (
        <section aria-labelledby="invites-heading" className="flex flex-col gap-3.5">
          <h2 id="invites-heading" className="flex items-center gap-2.5 text-lg font-semibold">
            Pending invites
            <span className="rounded-full bg-primary px-2 text-xs leading-5 text-primary-foreground">
              {invites.length}
            </span>
          </h2>
          {invites.map((invite) => (
            <InviteCard key={invite.id} invite={invite} />
          ))}
        </section>
      )}

      <section aria-labelledby="circles-heading" className="flex flex-col gap-3.5">
        <h2 id="circles-heading" className="text-lg font-semibold">
          My circles
        </h2>
        <div className="grid gap-5 md:grid-cols-2">
          {circles.data.circles.map((circle) => (
            <CircleCard key={circle.id} circle={circle} />
          ))}
          <button
            type="button"
            onClick={() => setNewCircleOpen(true)}
            className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-input p-6 text-center hover:bg-card"
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Plus className="size-4" aria-hidden="true" />
            </span>
            <span className="font-semibold">Start a new circle</span>
            <span className="max-w-[280px] text-[13px] text-muted-foreground">
              Set the contribution, invite 2 to 12 people, then choose the payout order.
            </span>
          </button>
        </div>
      </section>

      <NewCircleDialog open={newCircleOpen} onOpenChange={setNewCircleOpen} />
      <TopUpDialog open={topUpOpen} onOpenChange={setTopUpOpen} />
    </div>
  );
}

function InviteCard({ invite }: { invite: CircleSummaryDto }) {
  const navigate = useNavigate();
  const answer = useAnswerInvite();
  const accept = (yes: boolean) =>
    answer.mutate(
      { id: invite.id, accept: yes },
      { onSuccess: () => yes && navigate(`/circles/${invite.id}`) },
    );

  return (
    <article className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-[22px] py-5 shadow-[0_1px_2px_rgba(18,19,22,0.04)]">
      <div className="flex min-w-0 grow flex-col gap-1.5">
        <div className="flex items-center gap-2.5">
          <h3 className="font-semibold">{invite.name}</h3>
          <CircleStatusBadge status={invite.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          Invited by {invite.organizerName} · <Money kobo={invite.contributionKobo} />{" "}
          {invite.frequency} · {invite.memberCount} members · pot{" "}
          <Money kobo={invite.contributionKobo * invite.memberCount} />
        </p>
        {answer.isError && <Alert className="mt-1">{answer.error.message}</Alert>}
      </div>
      <div className="flex gap-2.5">
        <Button variant="secondary" disabled={answer.isPending} onClick={() => accept(false)}>
          Decline
        </Button>
        <Button
          loading={answer.isPending && answer.variables?.accept}
          loadingText="Joining..."
          disabled={answer.isPending}
          onClick={() => accept(true)}
        >
          Accept invite
        </Button>
      </div>
    </article>
  );
}

function CircleCard({ circle }: { circle: CircleSummaryDto }) {
  const organisedBy = circle.myRole === "organizer" ? "you" : circle.organizerName;
  const round =
    circle.status === "active" ? `${circle.currentRound} of ${circle.memberCount}` : "—";
  const members =
    circle.status === "forming"
      ? `${circle.acceptedCount} of ${circle.memberCount}`
      : String(circle.memberCount);

  return (
    <Card className="flex flex-col gap-4 px-[22px] py-5">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 grow flex-col gap-0.5">
          <h3 className="text-[17px] font-semibold">{circle.name}</h3>
          <p className="text-[13px] text-muted-foreground">
            {frequencyLabel[circle.frequency]} · organised by {organisedBy}
          </p>
        </div>
        <CircleStatusBadge status={circle.status} />
      </div>
      <dl className="grid grid-cols-3 gap-3 text-[13px]">
        <div>
          <dt className="text-muted-foreground">Contribution</dt>
          <dd className="money font-semibold">
            <Money kobo={circle.contributionKobo} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Round</dt>
          <dd className="money font-semibold">{round}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Members</dt>
          <dd className="money font-semibold">{members}</dd>
        </div>
      </dl>
      <div className="mt-auto flex items-center gap-3 border-t border-border pt-3.5">
        <div className="grow">
          {owesThisRound(circle) && <Badge tone="warning">You owe this round</Badge>}
        </div>
        <Link
          to={`/circles/${circle.id}`}
          className="flex items-center gap-1 text-sm font-semibold text-primary hover:text-primary-hover"
        >
          Open circle
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}
