import { CampusCompetitionWorkspace } from "~/components/campus-competition-workspace";

export function meta() {
  return [{ title: "校内赛管理 | TARSGO" }];
}

export default function CampusCompetitionAdminPage() { return <CampusCompetitionWorkspace admin />; }
