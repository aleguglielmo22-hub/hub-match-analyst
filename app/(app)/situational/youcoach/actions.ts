"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWorkspace } from "@/lib/supabase/queries";
import { isUuid } from "@/lib/load-result";

/** Salva note e tag personali. L'aggiornamento automatico dal sito non li tocca mai. */
export async function saveYoucoachNotes(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return;
  const workspace = await getCurrentWorkspace();
  if (!workspace) return;

  const note = String(formData.get("note_utente") ?? "").slice(0, 20_000).trim();
  const tags = String(formData.get("tag_utente") ?? "")
    .split(",")
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 30);

  const supabase = await createClient();
  const { error } = await supabase
    .from("youcoach_drills")
    .update({ note_utente: note || null, tag_utente: tags })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) {
    console.error("[YouCoach] Salvataggio note fallito:", error);
    throw new Error("Impossibile salvare le note");
  }
  revalidatePath(`/situational/youcoach/${id}`);
}
