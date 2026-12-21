import { registerSchema, type PublicUser, type RegisterInput } from "@ajo/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { AuthLayout } from "@/components/AuthLayout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ME_KEY } from "@/hooks/useMe";
import { useZodForm } from "@/hooks/useZodForm";
import { api, ApiError } from "@/lib/api";

// The API's "already taken" errors, and the field each belongs under.
const takenField = { EMAIL_TAKEN: "email", USERNAME_TAKEN: "username" } as const;

export function RegisterPage() {
  const form = useZodForm(registerSchema, {
    displayName: "",
    username: "",
    email: "",
    password: "",
  });
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const register = useMutation({
    mutationFn: (input: RegisterInput) =>
      api<PublicUser>("/auth/register", { method: "POST", body: input }),
    onSuccess: (user) => {
      queryClient.clear();
      queryClient.setQueryData(ME_KEY, user);
      navigate("/", { replace: true });
    },
    onError: (error) => {
      const field =
        error instanceof ApiError ? takenField[error.code as keyof typeof takenField] : undefined;
      if (field) form.setFieldError(field, error.message);
      else form.showApiFieldErrors(error);
    },
  });

  const unplacedError =
    register.isError &&
    !(
      register.error instanceof ApiError &&
      (register.error.code in takenField || register.error.details?.issues)
    );

  return (
    <AuthLayout title="Create your account">
      <form
        noValidate
        onSubmit={form.handleSubmit((input) => register.mutate(input))}
        className="flex flex-col gap-4"
      >
        {unplacedError && <Alert>{register.error?.message}</Alert>}
        <Field label="Display name" error={form.errors.displayName}>
          <Input autoComplete="name" {...form.field("displayName")} />
        </Field>
        <Field label="Username" error={form.errors.username}>
          <Input autoComplete="username" autoCapitalize="none" {...form.field("username")} />
        </Field>
        <Field label="Email" error={form.errors.email}>
          <Input type="email" autoComplete="email" {...form.field("email")} />
        </Field>
        <Field label="Password" hint="At least 8 characters" error={form.errors.password}>
          <Input type="password" autoComplete="new-password" {...form.field("password")} />
        </Field>
        <Button
          type="submit"
          size="lg"
          className="mt-1 w-full"
          loading={register.isPending}
          loadingText="Creating account..."
        >
          Create account
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-primary hover:text-primary-hover">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
