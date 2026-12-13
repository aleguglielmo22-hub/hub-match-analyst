import { notFound } from "next/navigation";
import { BoardEditor } from "@/components/lavagne/board-editor";
import { getLavagna } from "../actions";

export const metadata = {
  title: "Lavagna · AG Workspace",
};

export const dynamic = "force-dynamic";

export default async function LavagnaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const board = await getLavagna(id);
  if (!board) notFound();
  return <BoardEditor initial={board} />;
}
