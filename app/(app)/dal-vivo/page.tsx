import { LiveTaggerClient } from "@/components/live/live-tagger-client";
import { listLiveMatches } from "./actions";

export const metadata = {
  title: "Dal vivo · AG Workspace",
};

export const dynamic = "force-dynamic";

export default async function DalVivoPage() {
  const matches = await listLiveMatches();
  return <LiveTaggerClient matches={matches} />;
}
