import type { CircleDetailDto } from "@ajo/shared";
import { useState } from "react";
import { Link } from "react-router";
import { CircleStatusBadge } from "@/components/StatusBadge";
import { TopUpDialog } from "@/components/TopUpDialog";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { useWallet } from "@/hooks/useWallet";
import { frequencyLabel } from "@/lib/format";

export function CircleHeader({ circle }: { circle: CircleDetailDto }) {
  const organisedBy = circle.myRole === "organizer" ? "you" : circle.organizerName;
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Breadcrumb" className="text-[13px] text-muted-foreground">
        <Link to="/" className="hover:text-foreground">
          Dashboard
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page" className="font-medium text-foreground">
          {circle.name}
        </span>
      </nav>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-0 grow flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.02em]">
              {circle.name}
            </h1>
            <CircleStatusBadge status={circle.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {frequencyLabel[circle.frequency]} ·{" "}
            <Money kobo={circle.contributionKobo} className="font-semibold text-foreground" /> per
            member each round · {circle.memberCount} members · Organised by {organisedBy}
          </p>
        </div>
        {circle.status === "active" && <WalletChip />}
      </div>
    </div>
  );
}

/** The balance, right where you are about to pay. */
function WalletChip() {
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  if (!wallet.data) return null;
  return (
    <div className="flex items-center gap-2.5 rounded-[10px] border border-border bg-card px-3.5 py-2 text-[13px]">
      <span className="text-muted-foreground">Wallet</span>
      <Money kobo={wallet.data.balanceKobo} className="font-semibold" />
      <Button variant="link" size="sm" onClick={() => setOpen(true)}>
        Top up
      </Button>
      <TopUpDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
