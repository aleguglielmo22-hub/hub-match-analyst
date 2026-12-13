"use client";

import dynamic from "next/dynamic";

/** La codifica dal vivo legge la sessione salvata sull'iPad: si disegna solo nel browser. */
export const LiveTaggerClient = dynamic(() => import("./live-tagger").then((m) => m.LiveTagger), {
  ssr: false,
  loading: () => <p className="p-6 text-muted-foreground">Carico…</p>,
});
