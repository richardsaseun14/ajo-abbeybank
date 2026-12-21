import type { WalletTxDto } from "@ajo/shared";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { PageMessage } from "@/components/PageMessage";
import { StatCard } from "@/components/StatCard";
import { TopUpDialog } from "@/components/TopUpDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { useWallet, useWalletTransactions } from "@/hooks/useWallet";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function describe(tx: WalletTxDto): string {
  if (tx.type === "topup") return "Top-up";
  const kind = tx.type === "contribution" ? "Contribution" : "Payout";
  return `${kind} — ${tx.circleName} round ${tx.roundNumber}`;
}

export function WalletPage() {
  const wallet = useWallet();
  const [topUpOpen, setTopUpOpen] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Wallet"
        subtitle="Simulated wallet — contributions and payouts move play money only."
        action={
          <Button size="lg" onClick={() => setTopUpOpen(true)}>
            <Plus aria-hidden="true" />
            Top up
          </Button>
        }
      />
      {wallet.isPending ? (
        <PageMessage>Loading your wallet...</PageMessage>
      ) : wallet.isError ? (
        <PageMessage onRetry={() => void wallet.refetch()}>
          We could not load your wallet.
        </PageMessage>
      ) : (
        <div className="flex flex-wrap gap-5">
          <StatCard
            label="Available balance"
            kobo={wallet.data.balanceKobo}
            footnote="Simulated wallet — no real payments"
          />
          <StatCard
            label="Paid into circles"
            kobo={wallet.data.paidIntoCirclesKobo}
            footnote={plural(wallet.data.contributionCount, "contribution")}
          />
          <StatCard
            label="Received from circles"
            kobo={wallet.data.receivedFromCirclesKobo}
            footnote={plural(wallet.data.payoutCount, "payout")}
          />
        </div>
      )}
      <Transactions />
      <TopUpDialog open={topUpOpen} onOpenChange={setTopUpOpen} />
    </div>
  );
}

function Transactions() {
  const history = useWalletTransactions();
  const rows = history.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Card aria-labelledby="tx-heading" className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <h2 id="tx-heading" className="font-semibold">
          Transactions
        </h2>
        <span className="text-[13px] text-muted-foreground">Newest first</span>
      </div>
      {history.isPending ? (
        <p className="p-6 text-sm text-muted-foreground">Loading transactions...</p>
      ) : history.isError ? (
        <PageMessage onRetry={() => void history.refetch()}>
          We could not load your transactions.
        </PageMessage>
      ) : rows.length === 0 ? (
        <p className="p-6 text-sm text-muted-foreground">
          No transactions yet. Top up to get started.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-background text-left text-[13px] text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Date</th>
                <th className="px-4 py-2.5 font-semibold">Description</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-4 py-2.5 text-right font-semibold">Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history.hasNextPage && (
        <div className="flex justify-center border-t border-border p-4">
          <Button
            variant="secondary"
            loading={history.isFetchingNextPage}
            loadingText="Loading..."
            onClick={() => void history.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      )}
    </Card>
  );
}

function TransactionRow({ tx }: { tx: WalletTxDto }) {
  const incoming = tx.amountKobo > 0;
  const Icon = incoming ? ArrowDown : ArrowUp;
  return (
    <tr className="border-t border-border">
      <td className="px-4 py-4 font-semibold whitespace-nowrap text-muted-foreground">
        {formatDate(tx.createdAt)}
      </td>
      <td className="px-4 py-4">
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-md",
              incoming ? "bg-success-fill text-success" : "bg-muted text-muted-foreground",
            )}
          >
            <Icon className="size-3.5" />
          </span>
          {describe(tx)}
        </span>
      </td>
      <td className={cn("px-4 py-4 text-right font-semibold", incoming && "text-success")}>
        <Money kobo={tx.amountKobo} signed />
      </td>
      <td className="px-4 py-4 text-right text-muted-foreground">
        <Money kobo={tx.balanceAfterKobo} />
      </td>
    </tr>
  );
}
