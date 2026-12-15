"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Loader2, Check } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { loginErrorMessage } from "@/lib/auth/login-errors";
import { passwordProblems, MIN_PASSWORD_LENGTH } from "@/lib/auth/auth-links";
import { DEFAULT_AFTER_LOGIN } from "@/lib/auth/next-path";
import { focusNextFieldOnEnter } from "@/lib/forms/enter-key";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Nuova password, dopo il link dell'email (la sessione l'ha già aperta
 * /auth/conferma). Funziona anche da dentro l'app per cambiare password.
 */
export function ReimpostaPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [loading, setLoading] = useState(false);
  const problems = password || repeat ? passwordProblems(password, repeat) : [];

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (passwordProblems(password, repeat).length) return;
    setLoading(true);
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) {
        const msg = loginErrorMessage(error);
        toast.error(msg.title, { description: msg.description });
        setLoading(false);
        return;
      }
      toast.success("Password aggiornata");
      router.replace(DEFAULT_AFTER_LOGIN);
      router.refresh();
    } catch (err) {
      const msg = loginErrorMessage(err);
      toast.error(msg.title, { description: msg.description });
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Nuova password" description={`Scegli una password di almeno ${MIN_PASSWORD_LENGTH} caratteri.`}>
      <form onSubmit={handleSubmit} onKeyDown={focusNextFieldOnEnter} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="password">Nuova password</Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input id="password" type="password" required autoFocus minLength={MIN_PASSWORD_LENGTH}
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
        <Button type="submit" size="lg" className="w-full" disabled={loading || !password || problems.length > 0}>
          {loading ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Salvataggio…</>
          ) : (
            <><Check className="mr-2 h-4 w-4" />Salva la password</>
          )}
        </Button>
      </form>
    </AuthCard>
  );
}
