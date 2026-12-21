import { createBrowserRouter, Navigate } from "react-router";
import { AppShell } from "./components/AppShell";
import { RedirectIfLoggedIn, RequireAuth } from "./components/RequireAuth";
import { CircleDetailPage } from "./pages/CircleDetail";
import { DashboardPage } from "./pages/Dashboard";
import { LoginPage } from "./pages/Login";
import { ProfilePage } from "./pages/Profile";
import { RegisterPage } from "./pages/Register";
import { WalletPage } from "./pages/Wallet";

export const router = createBrowserRouter([
  {
    element: <RedirectIfLoggedIn />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: "/", element: <DashboardPage /> },
          { path: "/circles/:id", element: <CircleDetailPage /> },
          { path: "/wallet", element: <WalletPage /> },
          { path: "/profile", element: <ProfilePage /> },
        ],
      },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);
