import { Navbar } from "~/components/navbar";
import { PublicFooter } from "~/components/public-footer";
import { CampusCompetitionWorkspace } from "~/components/campus-competition-workspace";

export function meta() {
  return [{ title: "校内赛 | TARSGO" }];
}

export default function CampusCompetitionPage() {
  return <div className="min-h-screen bg-surface-primary text-fg-primary">
    <Navbar />
    <main className="public-route-content mx-auto min-h-[70vh] max-w-6xl px-5 pb-20 pt-32 sm:px-8 lg:pt-36">
      <CampusCompetitionWorkspace />
    </main>
    <PublicFooter />
  </div>;
}
