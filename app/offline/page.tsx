import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Hakuna mtandao",
  description: "KREDOO inahitaji mtandao ili kuonyesha kumbukumbu za wateja.",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="offline-page">
      <div className="offline-card">
        <span className="brand-mark">K</span>
        <h1>Hakuna mtandao</h1>
        <p>
          KREDOO haionyeshi kumbukumbu za wateja bila mtandao, kwa sababu salio la zamani linaweza
          kukupotosha. Unganisha mtandao kisha ujaribu tena.
        </p>
        <Link className="btn-primary" href="/dashboard">
          Jaribu tena
        </Link>
      </div>
    </main>
  );
}
