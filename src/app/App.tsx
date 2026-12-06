import { RouterProvider } from "react-router";
import { router } from "./routes";
import { GameProvider } from "./contexts/GameContext";
import { isConfigured } from "../lib/supabase";

export default function App() {
  if (!isConfigured) {
    return (
      <main className="min-h-dvh grid place-items-center p-6">
        <div className="panel max-w-lg p-8 space-y-3">
          <h1 className="text-3xl font-extrabold">Connect Supabase to start</h1>
          <p className="text-haze">
            This app needs a Supabase project. Copy <code className="text-chalk">.env.example</code> to{" "}
            <code className="text-chalk">.env.local</code>, add your project URL and anon key, then restart the dev
            server. On Vercel, add the same two values under Settings → Environment Variables.
          </p>
        </div>
      </main>
    );
  }
  return (
    <GameProvider>
      <div className="stage-floor" aria-hidden />
      <RouterProvider router={router} />
    </GameProvider>
  );
}
