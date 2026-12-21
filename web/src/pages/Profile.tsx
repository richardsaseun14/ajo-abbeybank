import { updateProfileSchema, type PublicUser } from "@ajo/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useId } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ME_KEY, useMe } from "@/hooks/useMe";
import { useZodForm } from "@/hooks/useZodForm";
import { api } from "@/lib/api";
import { isFieldError } from "@/lib/forms";

export function ProfilePage() {
  const me = useMe().data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Profile"
        subtitle="Your display name is what other members see next to your username."
      />
      {/* RequireAuth only renders this page once we know who is logged in. */}
      {me && <ProfileForm me={me} />}
    </div>
  );
}

function ProfileForm({ me }: { me: PublicUser }) {
  const queryClient = useQueryClient();
  const form = useZodForm(updateProfileSchema, { displayName: me.displayName });
  const save = useMutation({
    mutationFn: (input: { displayName: string }) =>
      api<PublicUser>("/me", { method: "PATCH", body: input }),
    onSuccess: (user) => queryClient.setQueryData(ME_KEY, user),
  });
  const changed = form.values.displayName.trim() !== me.displayName;

  return (
    <Card className="flex max-w-[640px] flex-col gap-5 p-6">
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit((input) =>
          save.mutate(input, { onError: (error) => form.showApiFieldErrors(error) }),
        )}
      >
        <Avatar
          name={me.displayName}
          className="size-[72px] bg-primary text-2xl text-primary-foreground"
        />
        {save.isError && !isFieldError(save.error) && <Alert>{save.error.message}</Alert>}
        {save.isSuccess && !changed && <Alert tone="info">Your display name is saved.</Alert>}
        <Field label="Display name" hint="2 to 60 characters" error={form.errors.displayName}>
          <Input autoComplete="name" {...form.field("displayName")} />
        </Field>
        <div className="flex flex-col gap-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <LockedField label="Username" value={`@${me.username}`} />
            <LockedField label="Email" value={me.email} />
          </div>
          <p className="text-xs text-muted-foreground">Username and email cannot be changed.</p>
        </div>
        <div className="flex gap-2.5 border-t border-border pt-5">
          <Button
            type="submit"
            size="lg"
            disabled={!changed}
            loading={save.isPending}
            loadingText="Saving..."
          >
            Save changes
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            disabled={!changed}
            onClick={() => form.setValue("displayName", me.displayName)}
          >
            Discard
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** A read-only value with a lock. Not a Field: the label must point at the input, not its wrapper. */
function LockedField({ label, value }: { label: string; value: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-[7px]">
      <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      <div className="relative">
        <Input id={id} value={value} disabled readOnly className="pr-9" />
        <Lock
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    </div>
  );
}
