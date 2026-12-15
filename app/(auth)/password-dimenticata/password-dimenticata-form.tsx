"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig, MISSING_SUPABASE_CONFIG_MESSAGE } from "@/lib/supabase/config";
import { loginErrorMessage } from "@/lib/auth/login-errors";
import { confirmLink, RESET_PASSWORD_PATH } from "@/lib/auth/auth-links";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const configMissing = getSupabaseConfig() === null;

/**
 * Invio del link per scegliere una nuova password. Il messaggio finale è lo
 * stesso anche se l'email non esiste: così non si rivela chi ha un account.
 */
export function PasswordDimenticataForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim() || configMissing) return;
    setLoading(true);
    try {
      const { error } = await createClient().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: confirmLink(window.location.origin, RESET_PASSWORD_PATH),
      });
      if (error) {
        const msg = loginErrorMessage(error);
        toast.error(msg.title, { description: msg.description });
        setLoading(false);
        return;
      }
      setSent(true);
    } catch (err) {
      const msg = loginErrorMessage(err);
      toast.error(msg.title, { description: msg.description });
    }
    setLoading(false);
  }

  return (
    <AuthCard title="Password dimenticata" description="Ti mandiamo un link per sceglierne una nuova.">
      {configMissing && <AuthNotice tone="error">{MISSING_SUPABASE_CONFIG_MESSAGE}</AuthNotice>}
      {sent ? (
        <AuthNotice tone="success">
          Se esiste un account con questa email, riceverai a breve un link. Aprilo da questo
          dispositivo. Se non lo trovi, guarda nella posta indesiderata.
        </AuthNotice>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input id="email" type="email" required autoFocus autoComplete="email" inputMode="email"
                enterKeyHint="send" placeholder="nome@esempio.it" value={email}
                onChange={(e) => setEmail(e.target.value)} disabled={loading} className="pl-8" />
            </div>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={loading || configMissing || !email.trim()}>
            {loading ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Invio…</>
            ) : (
              <><Send className="mr-2 h-4 w-4" />Invia il link</>
            )}
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="text-primary-text underline-offset-4 hover:underline">Torna all&apos;accesso</Link>
      </p>
    </AuthCard>
  );
}
