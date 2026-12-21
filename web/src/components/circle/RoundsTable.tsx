import type { CircleDetailDto } from "@ajo/shared";
import { RoundStatusBadge } from "@/components/StatusBadge";
import { Card } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { formatDate } from "@/lib/format";
import { accepted } from "./parts";

/**
 * Every round: those already opened come from the server; the rest are
 * upcoming, with the recipient taken from the payout order.
 */
export function RoundsTable({
  circle,
  meId,
  title = "Rounds",
}: {
  circle: CircleDetailDto;
  meId: string;
  title?: string;
}) {
  const members = accepted(circle);
  const pot = circle.contributionKobo * circle.memberCount;
  const rows = Array.from({ length: circle.memberCount }, (_, i) => {
    const number = i + 1;
    const round = circle.rounds.find((r) => r.number === number);
    const recipient = round
      ? circle.members.find((m) => m.userId === round.recipientUserId)
      : members.find((m) => m.payoutPosition === number);
    return {
      number,
      recipient,
      status: round?.status ?? ("upcoming" as const),
      date: round ? formatDate(round.paidOutAt ?? round.expectedDueDate) : "—",
    };
  });

  return (
    <Card aria-labelledby="rounds-heading" className="overflow-hidden">
      <h2 id="rounds-heading" className="px-6 py-4 text-lg font-semibold">
        {title}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-background text-left text-[13px] text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Round</th>
              <th className="px-4 py-2.5 font-semibold">Recipient</th>
              <th className="px-4 py-2.5 text-right font-semibold">Pot</th>
              <th className="px-4 py-2.5 font-semibold">Status</th>
              <th className="px-4 py-2.5 font-semibold">Date</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.number} className="border-t border-border">
                <td className="money px-4 py-3">{row.number}</td>
                <td className="px-4 py-3">
                  {row.recipient?.displayName ?? "—"}
                  {row.recipient?.userId === meId && " (you)"}
                </td>
                <td className="px-4 py-3 text-right">
                  <Money kobo={pot} />
                </td>
                <td className="px-4 py-3">
                  <RoundStatusBadge status={row.status} />
                </td>
                <td className="px-4 py-3 text-muted-foreground">{row.date}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
