import { formatNaira, type CircleDetailDto } from "@ajo/shared";
import { Link } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Money } from "@/components/ui/money";
import { usePayShare } from "@/hooks/useCircleActions";
import { useWallet } from "@/hooks/useWallet";
import { ApiError } from "@/lib/api";

export function PayShareDialog({
  circle,
  open,
  onOpenChange,
}: {
  circle: CircleDetailDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pay = usePayShare(circle.id, circle.currentRound);
  const balance = useWallet().data?.balanceKobo;
  const amount = circle.contributionKobo;
  const short = pay.error instanceof ApiError && pay.error.code === "INSUFFICIENT_FUNDS";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Pay your share">
        <div className="flex flex-col gap-1 rounded-[10px] border border-accent-border bg-accent p-5">
          <Money
            kobo={amount}
            className="font-display text-[30px] leading-9 font-bold tracking-[-0.02em]"
          />
          <span className="text-[13px] text-accent-foreground">
            {circle.name} · round {circle.currentRound}
          </span>
        </div>
        {short ? (
          <Alert tone="warning">
            Not enough in your wallet —{" "}
            <Link to="/wallet" className="underline">
              Top up
            </Link>
            {balance !== undefined && (
              <span className="mt-1 block font-normal">
                Needed <Money kobo={amount} /> · balance <Money kobo={balance} /> · short by{" "}
                <Money kobo={amount - balance} />
              </span>
            )}
          </Alert>
        ) : pay.isError ? (
          <Alert>{pay.error.message}. Your wallet was not charged.</Alert>
        ) : (
          balance !== undefined && (
            <p className="text-[13px] text-muted-foreground">
              From your wallet. Balance after:{" "}
              <Money kobo={balance - amount} className="font-semibold text-foreground" />
            </p>
          )
        )}
        <div className="flex gap-2.5">
          <Button
            size="lg"
            className="grow"
            disabled={short}
            loading={pay.isPending}
            loadingText="Paying..."
            aria-label={pay.isPending ? undefined : `Pay ${formatNaira(amount)}`}
            onClick={() => pay.mutate(undefined, { onSuccess: () => onOpenChange(false) })}
          >
            Pay <Money kobo={amount} />
          </Button>
          <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
