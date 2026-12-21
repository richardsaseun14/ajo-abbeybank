import { loginSchema, type LoginInput, type PublicUser } from "@ajo/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import { AuthLayout } from "@/components/AuthLayout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ME_KEY } from "@/hooks/useMe";
import { useZodForm } from "@/hooks/useZodForm";
import { api, ApiError } from "@/lib/api";

export function LoginPage() {
  const form = useZodForm(loginSchema, { email: "", password: "" });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // RequireAuth sends people here with the page they wanted; go back there after.
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";

  const login = useMutation({
    mutationFn: (input: LoginInput) =>
      api<PublicUser>("/auth/login", { method: "POST", body: input }),
    onSuccess: (user) => {
      queryClient.clear(); // nothing cached from a previous user may leak into this session
      queryClient.setQueryData(ME_KEY, user);
      navigate(from, { replace: true });
    },
    onError: (error) => form.showApiFieldErrors(error),
  });

  const badCredentials = login.error instanceof ApiError && login.error.status === 401;

  return (
    <AuthLayout title="Log in">
      <form
        noValidate
        onSubmit={form.handleSubmit((input) => login.mutate(input))}
        className="flex flex-col gap-4"
      >
        {login.isError && !form.errors.email && !form.errors.password && (
          <Alert>{login.error.message}</Alert>
        )}
        <Field label="Email" error={form.errors.email}>
          <Input
            type="email"
            autoComplete="email"
            aria-invalid={badCredentials || undefined}
            {...form.field("email")}
          />
        </Field>
        <Field label="Password" error={form.errors.password}>
          <Input
            type="password"
            autoComplete="current-password"
            aria-invalid={badCredentials || undefined}
            {...form.field("password")}
          />
        </Field>
        <Button
          type="submit"
          size="lg"
          className="mt-1 w-full"
          loading={login.isPending}
          loadingText="Logging in..."
        >
          Log in
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        New here?{" "}
        <Link to="/register" className="font-semibold text-primary hover:text-primary-hover">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
