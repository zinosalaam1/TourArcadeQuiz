import { createBrowserRouter, Navigate } from "react-router";
import Landing from "./pages/Landing";
import AdminLogin from "./pages/AdminLogin";
import TeamJoin from "./pages/TeamJoin";
import TeamView from "./pages/TeamView";
import Spectate from "./pages/Spectate";

export const router = createBrowserRouter([
  { path: "/", Component: Landing },
  // The sign-in page is not linked anywhere; the quiz master bookmarks it.
  { path: "/quizmaster", Component: AdminLogin },
  { path: "/team-join", Component: TeamJoin },
  // Loaded on demand so team phones don't download the control room.
  { path: "/admin", lazy: () => import("./pages/AdminPanel").then((m) => ({ Component: m.default })) },
  { path: "/team", Component: TeamView },
  { path: "/watch", Component: Spectate },
  { path: "*", element: <Navigate to="/" replace /> },
]);

// Only the home page belongs in search results. Set in the page rather than robots.txt,
// which anyone can read and would reveal the quiz master's sign-in address.
const robots = (path: string) =>
  document.querySelector('meta[name="robots"]')?.setAttribute("content", path === "/" ? "index, follow" : "noindex, nofollow");
robots(router.state.location.pathname);
router.subscribe((state) => robots(state.location.pathname));
