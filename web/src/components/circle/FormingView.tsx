import type { CircleDetailDto } from "@ajo/shared";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PayoutOrderList } from "@/components/PayoutOrderList";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import {
  useCancelCircle,
  useLeaveCircle,
  useSavePayoutOrder,
  useStartCircle,
} from "@/hooks/useCircleActions";
import { useAnswerInvite } from "@/hooks/useCircles";
import { InviteForm } from "./InviteForm";
import { accepted, DetailsCard, Panel, SeatList, SegmentBar, seated } from "./parts";

type ViewProps = { circle: CircleDetailDto; meId: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A circle still gathering members: what you see depends on who you are in it. */
export function FormingView({ circle, meId }: ViewProps) {
  const isOrganizer = circle.myRole === "organizer";
  const isInvitee = circle.myStatus === "invited";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        {isInvitee && <InviteAnswerCard circle={circle} />}
        <Panel title="Seats" note={`${circle.acceptedCount} of ${circle.memberCount} filled`}>
          <SegmentBar total={circle.memberCount} filled={circle.acceptedCount} />
          <SeatList circle={circle} meId={meId} />
          {isOrganizer ? (
            seated(circle).length < circle.memberCount ? (
              <div className="border-t border-border pt-5">
                <InviteForm circle={circle} />
              </div>
            ) : null
          ) : (
            <p className="text-xs text-muted-foreground">
              The circle starts once all {circle.memberCount} seats are accepted. Only the organiser
              can invite or start.
            </p>
          )}
        </Panel>
        {isOrganizer ? (
          <EditablePayoutOrder circle={circle} meId={meId} />
        ) : (
          <Panel title="Payout order" note="Set by the organiser">
            <PayoutOrderList
              members={accepted(circle)}
              meId={meId}
              editable={false}
              onChange={() => {}}
            />
            <p className="text-xs text-muted-foreground">
              The order locks when the circle starts and cannot change after that.
            </p>
          </Panel>
        )}
      </div>
      <div className="flex flex-col gap-6">
        {isOrganizer && <StartCard circle={circle} />}
        <DetailsCard circle={circle} meId={meId} />
        {isOrganizer && <CancelCard circle={circle} />}
        {!isOrganizer && !isInvitee && <LeaveCard circle={circle} />}
      </div>
    </div>
  );
}

function InviteAnswerCard({ circle }: { circle: CircleDetailDto }) {
  const navigate = useNavigate();
  const answer = useAnswerInvite();
  const reply = (accept: boolean) =>
    answer.mutate({ id: circle.id, accept }, { onSuccess: () => !accept && navigate("/") });

  return (
    <Panel title={`${circle.organizerName} invited you to this circle`}>
      <dl className="grid gap-4 rounded-[10px] border border-accent-border bg-accent p-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold text-accent-foreground">You pay each round</dt>
          <dd className="text-lg font-semibold">
            <Money kobo={circle.contributionKobo} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-accent-foreground">You receive once</dt>
          <dd className="text-lg font-semibold">
            <Money kobo={circle.contributionKobo * circle.memberCount} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-accent-foreground">Rounds</dt>
          <dd className="money text-lg font-semibold">
            {circle.memberCount} {circle.frequency}
          </dd>
        </div>
      </dl>
      {answer.isError && <Alert>{answer.error.message}</Alert>}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          size="lg"
          loading={answer.isPending && answer.variables?.accept}
          loadingText="Joining..."
          disabled={answer.isPending}
          onClick={() => reply(true)}
        >
          Accept invite
        </Button>
        <Button
          variant="secondary"
          size="lg"
          disabled={answer.isPending}
          onClick={() => reply(false)}
        >
          Decline
        </Button>
        <span className="text-[13px] text-muted-foreground">
          Accepting holds your seat. You can still leave until the circle starts.
        </span>
      </div>
    </Panel>
  );
}

/** The organizer's order, changed locally with the arrows until saved. */
function EditablePayoutOrder({ circle, meId }: ViewProps) {
  const members = accepted(circle);
  const [draft, setDraft] = useState<string[] | null>(null);
  const save = useSavePayoutOrder(circle.id);

  // A draft only counts while it still lists exactly the accepted members.
  const draftValid =
    draft !== null &&
    draft.length === members.length &&
    members.every((m) => draft.includes(m.userId));
  const shown = draftValid ? draft.map((id) => members.find((m) => m.userId === id)!) : members;

  return (
    <Panel title="Payout order" note="Use the arrows to reorder">
      <PayoutOrderList
        members={shown}
        meId={meId}
        editable={members.length > 1}
        onChange={setDraft}
      />
      {save.isError && <Alert>{save.error.message}</Alert>}
      {draftValid && (
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            loading={save.isPending}
            loadingText="Saving..."
            onClick={() => save.mutate(draft, { onSuccess: () => setDraft(null) })}
          >
            Save order
          </Button>
          <span className="text-[13px] text-muted-foreground">Unsaved changes</span>
        </div>
      )}
    </Panel>
  );
}

function StartCard({ circle }: { circle: CircleDetailDto }) {
  const [open, setOpen] = useState(false);
  const start = useStartCircle(circle.id);
  const pending = circle.members.filter((m) => m.status === "invited");
  const empty = circle.memberCount - seated(circle).length;
  const ready = circle.acceptedCount === circle.memberCount;

  const waiting =
    pending.length > 0
      ? `Waiting on ${plural(pending.length, "invite")} — ${pending.map((m) => m.displayName).join(", ")} ${pending.length === 1 ? "has" : "have"} not accepted yet.`
      : empty > 0
        ? `Invite ${empty === 1 ? "1 more person" : `${empty} more people`} to fill every seat.`
        : null;

  return (
    <Panel title="Start the circle">
      <Button size="lg" disabled={!ready} onClick={() => setOpen(true)}>
        Start circle
      </Button>
      {!ready && waiting && (
        <p className="flex gap-2 rounded-lg border border-warning-border bg-warning-fill px-3 py-2.5 text-[13px] text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{waiting}</span>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Starting locks the members and the payout order. Round 1 opens right away.
      </p>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Start ${circle.name}?`}
        confirmLabel="Start circle"
        cancelLabel="Not yet"
        pendingLabel="Starting..."
        pending={start.isPending}
        error={start.error?.message}
        onConfirm={() => start.mutate(undefined, { onSuccess: () => setOpen(false) })}
      >
        All {circle.memberCount} seats are accepted. Starting locks the members and the payout order
        for every round, and opens round 1.
      </ConfirmDialog>
    </Panel>
  );
}

function CancelCard({ circle }: { circle: CircleDetailDto }) {
  const [open, setOpen] = useState(false);
  const cancel = useCancelCircle(circle.id);
  return (
    <Panel title="Cancel circle">
      <p className="text-[13px] text-muted-foreground">
        Only possible while the circle is forming. As organiser you cannot leave — you can only
        cancel.
      </p>
      <Button variant="danger-outline" size="lg" onClick={() => setOpen(true)}>
        Cancel circle
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Cancel ${circle.name}?`}
        confirmLabel="Cancel circle"
        cancelLabel="Keep circle"
        pendingLabel="Cancelling..."
        danger
        pending={cancel.isPending}
        error={cancel.error?.message}
        onConfirm={() => cancel.mutate(undefined, { onSuccess: () => setOpen(false) })}
      >
        All accepted seats are released and pending invites are withdrawn. A cancelled circle cannot
        be restarted.
      </ConfirmDialog>
    </Panel>
  );
}

function LeaveCard({ circle }: { circle: CircleDetailDto }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const leave = useLeaveCircle(circle.id);
  return (
    <Panel title="Leave circle">
      <p className="text-[13px] text-muted-foreground">
        You can leave until the circle starts. Your seat opens up for someone else.
      </p>
      <Button variant="danger-outline" size="lg" onClick={() => setOpen(true)}>
        Leave circle
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Leave ${circle.name}?`}
        confirmLabel="Leave circle"
        cancelLabel="Stay"
        pendingLabel="Leaving..."
        danger
        pending={leave.isPending}
        error={leave.error?.message}
        onConfirm={() => leave.mutate(undefined, { onSuccess: () => navigate("/") })}
      >
        Your seat is released and you lose access to this circle. The organiser would need to invite
        you again.
      </ConfirmDialog>
    </Panel>
  );
}
