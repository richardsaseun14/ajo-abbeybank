import { createCircleSchema, formatNaira, parseNairaToKobo } from "@ajo/shared";
import { useNavigate } from "react-router";
import { z } from "zod";
import { Alert } from "./ui/alert";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { NairaInput } from "./ui/naira-input";
import { useCreateCircle } from "@/hooks/useCircles";
import { useZodForm } from "@/hooks/useZodForm";
import { isFieldError, nairaField, wholeNumberField } from "@/lib/forms";

const rules = createCircleSchema.shape;

// The same rules as the API, but starting from what people type: text.
const newCircleForm = z.object({
  name: rules.name,
  contributionKobo: nairaField(rules.contributionKobo),
  memberCount: wholeNumberField(rules.memberCount, "Between 2 and 12 members, including you"),
  frequency: rules.frequency,
});

export function NewCircleDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New circle"
        description="You will invite members and set the payout order next."
      >
        <NewCircleForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function NewCircleForm({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const create = useCreateCircle();
  const form = useZodForm(newCircleForm, {
    name: "",
    contributionKobo: "",
    memberCount: "",
    frequency: "monthly",
  });

  const contribution = parseNairaToKobo(form.values.contributionKobo);
  const members = Number(form.values.memberCount);
  const membersKnown = Number.isInteger(members) && members >= 2;
  const pot = contribution !== null && membersKnown ? contribution * members : null;

  const submit = form.handleSubmit((input) =>
    create.mutate(input, {
      onSuccess: (circle) => {
        onDone();
        navigate(`/circles/${circle.id}`);
      },
      onError: (error) => form.showApiFieldErrors(error),
    }),
  );

  return (
    <form noValidate className="flex flex-col gap-5" onSubmit={submit}>
      {create.isError && !isFieldError(create.error) && <Alert>{create.error.message}</Alert>}
      <Field label="Circle name" hint="3 to 60 characters" error={form.errors.name}>
        <Input placeholder="Family Savings" {...form.field("name")} />
      </Field>
      <Field
        label="Contribution each round"
        hint="₦1,000.00 to ₦1,000,000.00"
        error={form.errors.contributionKobo}
      >
        <NairaInput placeholder="50,000.00" {...form.field("contributionKobo")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Members" hint="2 to 12, including you" error={form.errors.memberCount}>
          <Input inputMode="numeric" placeholder="3" {...form.field("memberCount")} />
        </Field>
        <Field
          label="Frequency"
          hint={membersKnown ? `${members} rounds, one each` : "One round per member"}
          error={form.errors.frequency}
        >
          <select
            className="h-11 w-full rounded-lg border border-input bg-card px-3.5 text-[15px]"
            {...form.field("frequency")}
          >
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </Field>
      </div>
      {pot !== null && (
        <p className="flex items-center justify-between rounded-lg bg-accent px-3.5 py-3 text-sm text-accent-foreground">
          <span>Each payout</span>
          <span className="money font-semibold">{formatNaira(pot)}</span>
        </p>
      )}
      <div className="flex gap-2.5 border-t border-border pt-5">
        <Button
          type="submit"
          size="lg"
          className="grow"
          loading={create.isPending}
          loadingText="Creating..."
        >
          Create circle
        </Button>
        <Button type="button" variant="secondary" size="lg" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
