import { Navigate, Outlet, useLocation } from "react-router";
import { useMe } from "@/hooks/useMe";
import { PageMessage } from "./PageMessage";

/** Lets logged-in people through; sends everyone else to log in first. */
export function RequireAuth() {
  const { data: me, isPending, isError, refetch } = useMe();
  const location = useLocation();

  if (isPending) return <PageMessage>Loading...</PageMessage>;
  if (isError) {
    return (
      <PageMessage onRetry={() => refetch()}>
        We could not reach the server. Nothing was changed.
      </PageMessage>
    );
  }
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** The other way round: log in and register are pointless once logged in. */
export function RedirectIfLoggedIn() {
  const { data: me, isPending } = useMe();
  if (isPending) return <PageMessage>Loading...</PageMessage>;
  return me ? <Navigate to="/" replace /> : <Outlet />;
}
