"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, Lock, User, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig, MISSING_SUPABASE_CONFIG_MESSAGE } from "@/lib/supabase/config";
import { loginErrorMessage } from "@/lib/auth/login-errors";
import { confirmLink, passwordProblems, MIN_PASSWORD_LENGTH } from "@/lib/auth/auth-links";
import { DEFAULT_AFTER_LOGIN } from "@/lib/auth/next-path";
import { focusNextFieldOnEnter } from "@/lib/forms/enter-key";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const configMissing = getSupabaseConfig() === null;

/**
 * Registrazione di un nuovo cliente. Il database accetta solo le email ammesse
 * (tabella accessi_consentiti, migrazione 0033) e crea a ciascuno il proprio
 * spazio di lavoro vuoto. Se Supabase chiede la conferma via email, si mostra
 * l'avviso; altrimenti si entra subito.
 */
export function RegistratiForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const problems = password || repeat ? passwordProblems(password, repeat) : [];

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim() || configMissing || passwordProblems(password, repeat).length) return;

    setLoading(true);
    const supabase = createClient();
    const cleanEmail = email.trim().toLowerCase();
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: name.trim() || undefined },
          emailRedirectTo: confirmLink(window.location.origin, DEFAULT_AFTER_LOGIN),
        },
      });
      if (error) {
        const msg = loginErrorMessage(error);
        toast.error(msg.title, { description: msg.description });
        setLoading(false);
        return;
      }
      if (data.session) {
        toast.success("Account creato");
        router.replace(DEFAULT_AFTER_LOGIN);
        router.refresh();
        return;
      }
      setSentTo(cleanEmail);
      setLoading(false);
    } catch (err) {
      const msg = loginErrorMessage(err);
      toast.error(msg.title, { description: msg.description });
      setLoading(false);
    }
  }

  if (sentTo) {
    return (
      <AuthCard title="Controlla la tua email" description="Manca solo un passaggio.">
        <AuthNotice tone="success">
          Abbiamo inviato un link di conferma a <strong>{sentTo}</strong>. Aprilo da questo
          dispositivo per attivare l&apos;account. Se non lo trovi, guarda nella posta
          indesiderata.
        </AuthNotice>
        <Link href="/login" className="text-sm text-primary-text underline-offset-4 hover:underline">
          Torna all&apos;accesso
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Crea il tuo account" description="Ogni account ha il proprio archivio, separato dagli altri.">
      {configMissing && <AuthNotice tone="error">{MISSING_SUPABASE_CONFIG_MESSAGE}</AuthNotice>}
      <form onSubmit={handleSubmit} onKeyDown={focusNextFieldOnEnter} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="name">Nome e cognome</Label>
          <div className="relative">
            <User className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input id="name" autoFocus autoComplete="name" value={name}
              onChange={(e) => setName(e.target.value)} disabled={loading} className="pl-8" />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input id="email" type="email" required autoComplete="email" inputMode="email"
              placeholder="nome@esempio.it" value={email}
              onChange={(e) => setEmail(e.target.value)} disabled={loading} className="pl-8" />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input id="password" type="password" required minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password" value={password}
              onChange={(e) => setPassword(e.target.value)} disabled={loading} className="pl-8" />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="repeat">Ripeti la password</Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input id="repeat" type="password" required autoComplete="new-password" enterKeyHint="go"
              value={repeat} onChange={(e) => setRepeat(e.target.value)} disabled={loading} className="pl-8" />
          </div>
          {repeat && problems.length > 0 && (
            <p className="text-xs text-muted-foreground">{problems.join(" ")}</p>
          )}
        </div>

        <Button type="submit" size="lg" className="w-full"
          disabled={loading || configMissing || !email.trim() || problems.length > 0 || !password}>
          {loading ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creazione…</>
          ) : (
            <><UserPlus className="mr-2 h-4 w-4" />Crea account</>
          )}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Hai già un account?{" "}
        <Link href="/login" className="text-primary-text underline-offset-4 hover:underline">Accedi</Link>
      </p>
    </AuthCard>
  );
}
