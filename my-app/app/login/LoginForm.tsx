"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  isFirebaseClientConfigured,
  signInWithFirebaseCustomToken,
} from "@/lib/firebase/client";

export default function LoginForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setErrorMessage("");

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const senha = String(formData.get("senha") ?? "");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });
      const responseBody = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof responseBody.error === "string"
            ? responseBody.error
            : "Não foi possível entrar.",
        );
      }

      if (isFirebaseClientConfigured()) {
        const tokenResponse = await fetch("/api/auth/firebase-token", { method: "POST" });
        const tokenBody: unknown = await tokenResponse.json();
        if (
          !tokenResponse.ok ||
          !tokenBody ||
          typeof tokenBody !== "object" ||
          !("customToken" in tokenBody) ||
          typeof tokenBody.customToken !== "string"
        ) {
          throw new Error("Não foi possível iniciar a sessão Firebase.");
        }
        await signInWithFirebaseCustomToken(tokenBody.customToken);
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível conectar ao serviço de autenticação.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8"
    >
      <header className="space-y-2">
        <p className="font-mono text-xs font-semibold tracking-[0.28em] text-cyan-300">
          SYNSTROM
        </p>
        <h1 className="text-2xl font-bold text-slate-100">Entrar na sua conta</h1>
        <p className="text-sm text-slate-400">
          Use o e-mail e a senha cadastrados no SynStrom.
        </p>
      </header>

      <div className="space-y-2">
        <label htmlFor="login-email" className="block text-sm font-medium text-slate-300">
          E-mail
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={180}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20"
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="login-password" className="block text-sm font-medium text-slate-300">
          Senha
        </label>
        <input
          id="login-password"
          name="senha"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-cyan-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60"
      >
        {loading ? "Validando..." : "Entrar"}
      </button>

      {errorMessage && (
        <p role="alert" aria-live="polite" className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
          {errorMessage}
        </p>
      )}

      <p className="text-center text-sm text-slate-400">
        Ainda não tem conta?{" "}
        <a href="/cadastro" className="font-semibold text-cyan-300 hover:text-cyan-200">
          Criar cadastro
        </a>
      </p>
    </form>
  );
}
