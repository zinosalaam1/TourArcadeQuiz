import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { X } from "lucide-react";
import { useGame } from "../contexts/GameContext";
import { supabase } from "../../lib/supabase";
import { Logo } from "./Stage";

/** Full-screen sheet of QR codes, one per team. Scanning one opens the join page with the code filled in. */
export default function JoinCodes({ onClose }: { onClose: () => void }) {
  const { teams } = useGame();
  const [qrs, setQrs] = useState<Record<number, { code: string; svg: string }>>({});

  useEffect(() => {
    supabase
      .from("team_codes")
      .select("team_id, code")
      .then(async ({ data }) => {
        const entries = await Promise.all(
          (data ?? []).map(async (c) => {
            const url = `${location.origin}/team-join?code=${encodeURIComponent(c.code)}`;
            const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#141029", light: "#ffffff" } });
            return [c.team_id, { code: c.code, svg }] as const;
          }),
        );
        setQrs(Object.fromEntries(entries));
      });
  }, [teams.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Join codes" className="fixed inset-0 z-50 overflow-y-auto bg-stage-deep p-4 sm:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Logo className="h-10" />
            <h2 className="text-2xl font-extrabold sm:text-3xl">Scan to join your team</h2>
          </div>
          <button className="btn btn-quiet" onClick={onClose} autoFocus>
            <X className="h-4 w-4" /> Close
          </button>
        </div>
        {teams.length === 0 ? (
          <p className="text-haze">Add teams under Teams first.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {teams.map((t) => (
              <li key={t.id} className="panel flex flex-col items-center gap-3 p-5 text-center">
                <p className="text-xl font-bold">{t.name}</p>
                {qrs[t.id] ? (
                  <div
                    className="w-full max-w-56 overflow-hidden rounded-xl bg-white p-2 [&>svg]:h-auto [&>svg]:w-full"
                    role="img"
                    aria-label={`QR code to join ${t.name}`}
                    dangerouslySetInnerHTML={{ __html: qrs[t.id].svg }} // SVG made locally by the qrcode library
                  />
                ) : (
                  <div className="aspect-square w-full max-w-56 animate-pulse rounded-xl bg-panel-raised" />
                )}
                <p className="score text-2xl tracking-[0.2em] text-bulb">{qrs[t.id]?.code ?? "…"}</p>
                <p className={`text-xs ${t.joined_at ? "text-good" : "text-haze"}`}>
                  {t.joined_at ? "Joined" : "Waiting for players"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
