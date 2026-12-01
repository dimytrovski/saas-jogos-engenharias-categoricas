import { redirect } from "next/navigation";
import LoginForm from "./LoginForm";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";

export default async function LoginPage() {
  const user = await getCurrentAuthenticatedUser();
  if (user) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <LoginForm />
    </main>
  );
}
