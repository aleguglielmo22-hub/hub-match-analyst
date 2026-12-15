import { ReimpostaPasswordForm } from "./reimposta-password-form";

export const metadata = {
  title: "Nuova password · AG Workspace",
};

/** Serve la sessione aperta dal link dell'email: senza, proxy.ts manda al login. */
export default function ReimpostaPasswordPage() {
  return <ReimpostaPasswordForm />;
}
