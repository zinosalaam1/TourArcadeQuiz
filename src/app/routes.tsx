import { createBrowserRouter, Navigate } from "react-router";
import Landing from "./pages/Landing";
import AdminLogin from "./pages/AdminLogin";
import TeamJoin from "./pages/TeamJoin";
import TeamView from "./pages/TeamView";

export const router = createBrowserRouter([
  { path: "/", Component: Landing },
  { path: "/admin-login", Component: AdminLogin },
  { path: "/team-join", Component: TeamJoin },
  // Loaded on demand so team phones don't download the control room.
  { path: "/admin", lazy: () => import("./pages/AdminPanel").then((m) => ({ Component: m.default })) },
  { path: "/team", Component: TeamView },
  { path: "*", element: <Navigate to="/" replace /> },
]);
