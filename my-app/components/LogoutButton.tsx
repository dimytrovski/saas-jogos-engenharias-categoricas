"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOutFirebaseClient } from "@/lib/firebase/client";

export default function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleLogout() {
    setLoading(true);
    setErrorMessage("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error("Não foi possível encerrar a sessão.");
      }
      await signOutFirebaseClient();
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Falha ao encerrar a sessão.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 transition hover:border-cyan-400 hover:text-cyan-200 disabled:opacity-60"
      >
        {loading ? "Saindo..." : "Sair"}
      </button>
      {errorMessage && (
        <p role="alert" className="text-sm text-rose-300">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
