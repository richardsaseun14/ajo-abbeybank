import { formatNaira, MAX_TOPUP_KOBO, MIN_TOPUP_KOBO, topupSchema } from "@ajo/shared";
import { z } from "zod";
import { Alert } from "./ui/alert";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";
import { Field } from "./ui/field";
import { NairaInput } from "./ui/naira-input";
import { useTopUp } from "@/hooks/useWallet";
import { useZodForm } from "@/hooks/useZodForm";
import { nairaField } from "@/lib/forms";

const topupForm = z.object({ amount: nairaField(topupSchema.shape.amountKobo) });
const quickAmounts = ["5,000", "20,000", "50,000"];

export function TopUpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The form mounts each time the dialog opens: fresh fields and a fresh payment key. */}
      <DialogContent title="Top up wallet">
        <TopUpForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TopUpForm({ onDone }: { onDone: () => void }) {
  const form = useZodForm(topupForm, { amount: "" });
  const topUp = useTopUp();

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit(({ amount }) => topUp.mutate(amount, { onSuccess: onDone }))}
    >
      {topUp.isError && <Alert>{topUp.error.message} Your wallet was not charged.</Alert>}
      <Field
        label="Amount"
        hint={`Between ${formatNaira(MIN_TOPUP_KOBO)} and ${formatNaira(MAX_TOPUP_KOBO)}`}
        error={form.errors.amount}
      >
        <NairaInput placeholder="0.00" {...form.field("amount")} />
      </Field>
      <div className="flex flex-wrap gap-2.5">
        {quickAmounts.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => form.setValue("amount", amount)}
            className="money rounded-full border border-input px-3 py-1.5 text-[13px] font-semibold hover:bg-accent aria-pressed:border-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
            aria-pressed={form.values.amount === amount}
          >
            + ₦{amount}
          </button>
        ))}
      </div>
      <div className="flex gap-2.5 border-t border-border pt-5">
        <Button
          type="submit"
          size="lg"
          className="grow"
          loading={topUp.isPending}
          loadingText="Topping up..."
        >
          Top up wallet
        </Button>
        <Button type="button" variant="secondary" size="lg" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
