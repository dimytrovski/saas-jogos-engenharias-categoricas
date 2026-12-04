"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";

interface Invoice {
  id: string;
  amountBRL: number | null;
  payerEmail: string | null;
  status: string | null;
  paymentId: string | null;
  paymentStatus: string | null;
  qrCode: string | null;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
  payable: boolean;
}

interface PixPayment {
  id: string;
  status: string;
  qrCode: string | null;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
}

function isInvoice(value: unknown): value is Invoice {
  if (!value || typeof value !== "object") {
    return false;
  }
  const invoice = value as Record<string, unknown>;
  return (
    typeof invoice.id === "string" &&
    (typeof invoice.amountBRL === "number" || invoice.amountBRL === null) &&
    (typeof invoice.payerEmail === "string" || invoice.payerEmail === null) &&
    (typeof invoice.status === "string" || invoice.status === null) &&
    (typeof invoice.paymentId === "string" || invoice.paymentId === null) &&
    (typeof invoice.paymentStatus === "string" || invoice.paymentStatus === null) &&
    (typeof invoice.qrCode === "string" || invoice.qrCode === null) &&
    (typeof invoice.qrCodeBase64 === "string" || invoice.qrCodeBase64 === null) &&
    (typeof invoice.ticketUrl === "string" || invoice.ticketUrl === null) &&
    typeof invoice.payable === "boolean"
  );
}

function getErrorMessage(body: unknown, fallback: string): string {
  if (
    body &&
    typeof body === "object" &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return fallback;
}

function getInvoiceStatusLabel(status: string | null): string {
  if (status === "paid") return "Pago";
  if (status === "pending") return "Pendente";
  return status || "Indefinido";
}

function formatCurrency(amount: number | null): string {
  if (amount === null) return "Valor indisponível";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amount);
}

async function requestInvoices(): Promise<Invoice[]> {
  const response = await fetch("/api/payments/invoices", {
    cache: "no-store",
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    throw new Error(
      getErrorMessage(
        body,
        response.status === 401
          ? "Entre na sua conta para consultar as cobranças."
          : "Não foi possível carregar as cobranças."
      )
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("invoices" in body) ||
    !Array.isArray(body.invoices)
  ) {
    throw new Error("A resposta do serviço de cobrança está inválida.");
  }

  return body.invoices.filter(isInvoice);
}

export default function BillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [generatedPayments, setGeneratedPayments] = useState<
    Record<string, PixPayment>
  >({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingInvoiceId, setCreatingInvoiceId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const loadInvoices = useCallback(async () => {
    try {
      setInvoices(await requestInvoices());
      setErrorMessage("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar as cobranças."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    void requestInvoices()
      .then((result) => {
        if (active) {
          setInvoices(result);
          setErrorMessage("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar as cobranças."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      !invoices.some(
        (invoice) => invoice.status === "pending" && invoice.paymentId
      )
    ) {
      return;
    }

    let active = true;
    let timeout: ReturnType<typeof setTimeout>;

    const pollInvoices = async () => {
      try {
        const updatedInvoices = await requestInvoices();
        if (!active) return;
        setInvoices(updatedInvoices);
        setErrorMessage("");
        if (
          updatedInvoices.some(
            (invoice) => invoice.status === "pending" && invoice.paymentId
          )
        ) {
          timeout = setTimeout(() => void pollInvoices(), 15000);
        }
      } catch (error) {
        if (!active) return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Não foi possível verificar o estado do pagamento."
        );
        timeout = setTimeout(() => void pollInvoices(), 15000);
      }
    };

    timeout = setTimeout(() => void pollInvoices(), 15000);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [invoices]);

  async function createPix(invoiceId: string) {
    setCreatingInvoiceId(invoiceId);
    setErrorMessage("");

    try {
      const response = await fetch("/api/payments/pix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ externalReference: invoiceId }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          getErrorMessage(body, "Não foi possível gerar o Pix.")
        );
      }
      if (
        !body ||
        typeof body !== "object" ||
        !("id" in body) ||
        (typeof body.id !== "string" && typeof body.id !== "number")
      ) {
        throw new Error("O Mercado Pago retornou uma resposta inválida.");
      }

      const payment: PixPayment = {
        id: String(body.id),
        status:
          "status" in body && typeof body.status === "string"
            ? body.status
            : "pending",
        qrCode:
          "qrCode" in body && typeof body.qrCode === "string"
            ? body.qrCode
            : null,
        qrCodeBase64:
          "qrCodeBase64" in body && typeof body.qrCodeBase64 === "string"
            ? body.qrCodeBase64
            : null,
        ticketUrl:
          "ticketUrl" in body && typeof body.ticketUrl === "string"
            ? body.ticketUrl
            : null,
      };
      setGeneratedPayments((current) => ({ ...current, [invoiceId]: payment }));
      await loadInvoices();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Não foi possível gerar o Pix."
      );
    } finally {
      setCreatingInvoiceId(null);
    }
  }

  function refreshInvoices() {
    setRefreshing(true);
    void loadInvoices();
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold tracking-[0.28em] text-cyan-300">
              SYNSTROM • CONTA
            </p>
            <h1 className="mt-2 text-3xl font-bold">Faturamento</h1>
            <p className="mt-2 text-sm text-slate-400">
              Consulte suas invoices e gere o pagamento Pix.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={refreshInvoices}
              disabled={loading || refreshing}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium hover:border-cyan-400 disabled:cursor-wait disabled:opacity-50"
            >
              {refreshing ? "Atualizando..." : "Atualizar"}
            </button>
            <Link
              href="/dashboard"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium hover:border-cyan-400"
            >
              Voltar
            </Link>
          </div>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"
          >
            <p>{errorMessage}</p>
            {errorMessage.includes("Entre na sua conta") && (
              <Link
                href="/login"
                className="mt-2 inline-block font-semibold underline"
              >
                Entrar
              </Link>
            )}
          </div>
        )}

        {loading ? (
          <p role="status" className="text-sm text-slate-400">
            Carregando suas cobranças...
          </p>
        ) : invoices.length === 0 ? (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-lg font-semibold">Nenhuma invoice encontrada</h2>
            <p className="mt-2 text-sm text-slate-400">
              As cobranças vinculadas à sua conta aparecerão aqui.
            </p>
          </section>
        ) : (
          <section className="space-y-4" aria-label="Suas invoices">
            {invoices.map((invoice) => {
              const generated = generatedPayments[invoice.id];
              const qrCodeBase64 =
                generated?.qrCodeBase64 ?? invoice.qrCodeBase64;
              const qrCode = generated?.qrCode ?? invoice.qrCode;
              const ticketUrl = generated?.ticketUrl ?? invoice.ticketUrl;

              return (
                <article
                  key={invoice.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2">
                      <p className="font-mono text-xs text-slate-500">
                        Invoice {invoice.id}
                      </p>
                      <h2 className="text-2xl font-semibold">
                        {formatCurrency(invoice.amountBRL)}
                      </h2>
                      <p className="text-sm text-slate-400">
                        {invoice.payerEmail || "E-mail não informado"}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        invoice.status === "paid"
                          ? "bg-emerald-400/10 text-emerald-300"
                          : "bg-amber-400/10 text-amber-200"
                      }`}
                    >
                      {getInvoiceStatusLabel(invoice.status)}
                    </span>
                  </div>

                  {invoice.status !== "paid" &&
                    (qrCodeBase64 || qrCode || ticketUrl) && (
                      <div className="mt-5 grid gap-5 border-t border-slate-800 pt-5 sm:grid-cols-[200px_1fr]">
                        {qrCodeBase64 && (
                          <Image
                            src={`data:image/png;base64,${qrCodeBase64}`}
                            alt={`QR Pix da invoice ${invoice.id}`}
                            width={192}
                            height={192}
                            unoptimized
                            className="mx-auto h-48 w-48 rounded-lg bg-white p-2"
                          />
                        )}
                        <div className="space-y-3">
                          <p className="font-medium">Pagamento Pix</p>
                          {qrCode && (
                            <div>
                              <p className="mb-1 text-xs text-slate-400">
                                Código Pix copia e cola
                              </p>
                              <code className="block break-all rounded-lg bg-slate-950 p-3 text-xs text-cyan-100">
                                {qrCode}
                              </code>
                            </div>
                          )}
                          {ticketUrl && (
                            <a
                              href={ticketUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block text-sm font-semibold text-cyan-300 underline"
                            >
                              Abrir pagamento no Mercado Pago
                            </a>
                          )}
                          <p className="text-xs text-slate-500">
                            Status do pagamento:{" "}
                            {generated?.status ||
                              invoice.paymentStatus ||
                              "aguardando"}
                          </p>
                        </div>
                      </div>
                    )}

                  {invoice.payable && (
                    <button
                      type="button"
                      onClick={() => void createPix(invoice.id)}
                      disabled={creatingInvoiceId !== null}
                      className="mt-5 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-50"
                    >
                      {creatingInvoiceId === invoice.id
                        ? "Preparando Pix..."
                        : qrCode || qrCodeBase64
                          ? "Atualizar Pix"
                          : "Gerar Pix"}
                    </button>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
