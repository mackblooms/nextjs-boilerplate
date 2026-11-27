import { Suspense } from "react";
import LoginClient from "./LoginClient";
import { UiLoadingState } from "../components/ui/primitives";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="auth-page">
          <div className="auth-column">
            <UiLoadingState title="Loading" description="One moment." />
          </div>
        </main>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
