import Link from "next/link";
import { redirect } from "next/navigation";
import { Brain, Download } from "lucide-react";
import { SectionHeader } from "@/components/app/section-header";
import { PageLoadError } from "@/components/app/load-error";
import { buttonVariants } from "@/components/ui/button";
import { TrainingTabs } from "@/components/youcoach/training-tabs";
import { YoucoachFiltersForm } from "@/components/youcoach/youcoach-filters";
import { YoucoachCard } from "@/components/youcoach/youcoach-card";
import { getCurrentWorkspace } from "@/lib/supabase/queries";
import { logLoadError } from "@/lib/load-result";
import {
  countActiveYoucoachFilters,
  parseYoucoachFilters,
  youcoachQueryString,
} from "@/lib/youcoach/filters";
import { loadYoucoachPage, YOUCOACH_PAGE_SIZE } from "./queries";

export const metadata = { title: "Training · YouCoach · AG Workspace" };
export const dynamic = "force-dynamic";

export default async function YoucoachPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseYoucoachFilters(await searchParams);

  let result: Awaited<ReturnType<typeof loadYoucoachPage>>;
  try {
    const workspace = await getCurrentWorkspace();
    if (!workspace) redirect("/login");
    result = await loadYoucoachPage(workspace.id, filters);
  } catch (err) {
    if (err instanceof Error && err.message === "NEXT_REDIRECT") throw err;
    if ((err as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw err;
    logLoadError("Training · YouCoach", err);
    return <PageLoadError />;
  }

  const { items, total } = result;
  const pages = Math.max(1, Math.ceil(total / YOUCOACH_PAGE_SIZE));
  const hasFilters = countActiveYoucoachFilters(filters) > 0 || !!filters.q;
  const exportHref = `/situational/youcoach/export?${youcoachQueryString(filters)}`;
  const pageHref = (p: number) =>
    `/situational/youcoach?${youcoachQueryString(filters, p > 0 ? { page: String(p) } : {})}`;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-10">
      <SectionHeader
        icon={Brain}
        title="Training"
        subtitle="Esercitazioni YouCoach, importate come archivio personale"
        actions={
          <a href={exportHref} className={buttonVariants({ variant: "outline", size: "lg" })}>
            <Download className="mr-2 h-4 w-4" />
            Esporta per Excel
          </a>
        }
      />
      <TrainingTabs active="youcoach" />

      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <YoucoachFiltersForm filters={filters} />

        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {total === 0
              ? hasFilters
                ? "Nessun esercizio con questi filtri."
                : "Nessun esercizio YouCoach importato."
              : `${total} esercizi${hasFilters ? " trovati" : ""} · l'esportazione segue i filtri attivi`}
          </p>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <YoucoachCard key={item.id} item={item} />
            ))}
          </div>

          {pages > 1 && (
            <nav className="flex items-center justify-between gap-3 pt-2" aria-label="Pagine">
              {filters.page > 0 ? (
                <Link href={pageHref(filters.page - 1)} className={buttonVariants({ variant: "outline" })}>
                  ← Precedente
                </Link>
              ) : (
                <span />
              )}
              <span className="text-xs text-muted-foreground">
                Pagina {filters.page + 1} di {pages}
              </span>
              {filters.page + 1 < pages ? (
                <Link href={pageHref(filters.page + 1)} className={buttonVariants({ variant: "outline" })}>
                  Successiva →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
