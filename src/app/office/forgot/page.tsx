import { requestOfficeReset } from "@/app/office/forgot/actions"
import { ResetRequestForm } from "@/components/password-reset-forms"

export default function OfficeForgotPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Passwort vergessen</h1>
        <p className="text-sm text-muted-foreground">
          Sie bekommen einen Link für ein neues Passwort. Das alte Passwort steht nicht in der E-Mail.
        </p>
      </div>
      <ResetRequestForm
        action={requestOfficeReset}
        emailLabel="E-Mail"
        button="Link senden"
        pendingLabel="Wird gesendet…"
        sentText="Der Link ist unterwegs. Er gilt 30 Minuten."
        backHref="/office/login"
        backLabel="Zur Anmeldung"
      />
    </main>
  )
}
