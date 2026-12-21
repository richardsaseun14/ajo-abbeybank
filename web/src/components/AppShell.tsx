import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LogOut, User } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ME_KEY, useMe } from "@/hooks/useMe";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Wordmark } from "./Wordmark";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "rounded-md px-3 py-[7px] text-sm font-medium",
    isActive ? "bg-nav-active text-foreground" : "text-muted-foreground hover:text-foreground",
  );

/** The top bar and page frame around every logged-in page. */
export function AppShell() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const logout = useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      // Forget everything this user loaded, then show the login page.
      queryClient.clear();
      queryClient.setQueryData(ME_KEY, null);
      navigate("/login", { replace: true });
    },
  });

  if (!me) return null; // RequireAuth renders this only for a logged-in user
  const firstName = me.displayName.split(" ")[0];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-4 px-4 sm:gap-8 sm:px-8">
          <NavLink to="/" aria-label="Ajo home">
            <Wordmark />
          </NavLink>
          <nav aria-label="Main" className="flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/wallet" className={navLinkClass}>
              Wallet
            </NavLink>
          </nav>
          <div className="grow" />
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-10 items-center gap-2.5 rounded-lg border border-border bg-card pr-2.5 pl-1.5">
              <Avatar name={me.displayName} />
              <span className="hidden text-sm font-medium sm:inline">{firstName}</span>
              <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Account menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <div className="px-2.5 py-2">
                <p className="text-sm font-semibold">{me.displayName}</p>
                <p className="text-xs text-muted-foreground">{me.email}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate("/profile")}>
                <User aria-hidden="true" /> Profile
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => logout.mutate()}>
                <LogOut aria-hidden="true" /> Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-7 px-4 pt-7 pb-14 sm:px-8">
        <Outlet />
      </main>
    </div>
  );
}
