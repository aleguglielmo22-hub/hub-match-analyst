import { LogoMark } from "@/components/brand/logo";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";

/** Riquadro comune alle pagine di accesso (registrazione, password). */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="w-full max-w-md border-border/60 bg-card/60 backdrop-blur-sm shadow-2xl shadow-overlay/40">
      <CardHeader className="space-y-2 text-center">
        <LogoMark size={40} className="mx-auto" />
        <p className="text-[10px] uppercase tracking-[0.25em] text-primary-text font-semibold">
          AG Workspace
        </p>
        <CardTitle className="text-2xl font-semibold tracking-tight">{title}</CardTitle>
        <CardDescription className="text-sm">{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Messaggio in evidenza (errore o conferma) dentro le pagine di accesso. */
export function AuthNotice({
  tone,
  children,
}: {
  tone: "error" | "success";
  children: React.ReactNode;
}) {
  const cls =
    tone === "error"
      ? "border-destructive/40 bg-destructive/10"
      : "border-primary/40 bg-primary/10";
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`mb-4 rounded-lg border px-3 py-2 text-sm text-muted-foreground ${cls}`}
    >
      {children}
    </p>
  );
}
