import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { Logo } from "../components/Stage";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setBusy(false);
      return setError("That email and password don't match a quiz master account.");
    }
    const { data: isAdmin } = await supabase.rpc("is_admin");
    setBusy(false);
    if (!isAdmin) {
      await supabase.auth.signOut();
      return setError("You're signed in, but this account isn't a quiz master yet. Add it to the admins table.");
    }
    navigate("/admin");
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 py-8">
      <Link to="/" className="btn btn-text self-start">
        <ArrowLeft className="h-4 w-4" /> Home
      </Link>
      <form onSubmit={signIn} className="my-auto space-y-6 pb-16">
        <div className="space-y-2">
          <Logo className="mb-4 h-12" />
          <h1 className="text-5xl font-extrabold">Quiz master</h1>
          <p className="text-haze">Sign in to run the game.</p>
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm text-haze">
              Email
            </label>
            <input
              id="email"
              type="email"
              className="field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="password" className="text-sm text-haze">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {error && (
            <p className="text-sm text-bad" role="alert">
              {error}
            </p>
          )}
        </div>
        <button type="submit" className="btn btn-bulb h-12 w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
