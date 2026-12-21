import type { CircleDetailDto } from "@ajo/shared";
import { Info } from "lucide-react";
import { useState } from "react";
import { NewCircleDialog } from "@/components/NewCircleDialog";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { formatDate } from "@/lib/format";
import { DetailsCard, Panel, SeatList, SegmentBar } from "./parts";
import { RoundsTable } from "./RoundsTable";

type ViewProps = { circle: CircleDetailDto; meId: string };

/** Every round paid out. Read-only: what happened, and a way to start again. */
export function CompletedView({ circle, meId }: ViewProps) {
  const [newOpen, setNewOpen] = useState(false);
  const pot = circle.contributionKobo * circle.memberCount;
  const closed = circle.rounds.at(-1)?.paidOutAt;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        <Panel
          title="Every round is complete"
          note={`${circle.memberCount} of ${circle.memberCount} rounds`}
        >
          <SegmentBar total={circle.memberCount} filled={circle.memberCount} />
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">You contributed</dt>
              {/* Everyone pays every round, so each member pays in exactly one pot. */}
              <dd className="text-xl font-semibold">
                <Money kobo={pot} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">You received</dt>
              <dd className="text-xl font-semibold">
                <Money kobo={pot} />
              </dd>
            </div>
            {closed && (
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Closed</dt>
                <dd className="text-xl font-semibold">{formatDate(closed)}</dd>
              </div>
            )}
          </dl>
          <p className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-[13px] text-muted-foreground">
            <Info className="size-4 shrink-0" aria-hidden="true" />
            This circle is closed and read-only. Everyone received the pot once.
          </p>
        </Panel>
        <RoundsTable circle={circle} meId={meId} title="Round history" />
      </div>
      <div className="flex flex-col gap-6">
        <DetailsCard circle={circle} meId={meId} />
        <Panel title="Start another circle">
          <p className="text-[13px] text-muted-foreground">
            A completed circle cannot be restarted. Create a new one with the same members instead.
          </p>
          <Button variant="secondary" size="lg" onClick={() => setNewOpen(true)}>
            New circle
          </Button>
        </Panel>
      </div>
      <NewCircleDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  );
}

/** Cancelled while forming. No money ever moved. */
export function CancelledView({ circle, meId }: ViewProps) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Panel title="This circle was cancelled">
        <p className="text-sm text-muted-foreground">
          The organiser cancelled it before it started, so no money moved. These were the seats at
          the time.
        </p>
        <SeatList circle={circle} meId={meId} />
      </Panel>
      <DetailsCard circle={circle} meId={meId} />
    </div>
  );
}
