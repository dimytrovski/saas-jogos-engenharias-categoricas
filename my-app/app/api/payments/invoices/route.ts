import { NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import {
  getFirestoreNumber,
  getFirestoreString,
  queryFirestoreDocuments,
} from "@/lib/firestore-rest";

export const runtime = "nodejs";

function getDocumentId(name: string | undefined): string | null {
  const lastSegment = name?.split("/").at(-1);
  return lastSegment || null;
}

export async function GET() {
  try {
    const user = await getCurrentAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { error: "Autenticação necessária." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const documents = await queryFirestoreDocuments({
      from: [{ collectionId: "billing_invoices" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "userId" },
          op: "EQUAL",
          value: { integerValue: user.id },
        },
      },
      limit: 50,
    });

    const invoices = documents.flatMap((document) => {
      const id = getDocumentId(document.name);
      if (!id) {
        return [];
      }

      const amountBRL = getFirestoreNumber(document.fields, "amountBRL");
      const payerEmail = getFirestoreString(document.fields, "payerEmail");
      const status = getFirestoreString(document.fields, "status");
      const paymentId = getFirestoreString(document.fields, "paymentId");
      const paymentStatus = getFirestoreString(document.fields, "paymentStatus");

      return [
        {
          id,
          amountBRL,
          payerEmail,
          status,
          paymentId,
          paymentStatus,
          qrCode: getFirestoreString(document.fields, "qrCode"),
          qrCodeBase64: getFirestoreString(document.fields, "qrCodeBase64"),
          ticketUrl: getFirestoreString(document.fields, "ticketUrl"),
          payable:
            status === "pending" &&
            amountBRL !== null &&
            amountBRL > 0 &&
            payerEmail !== null,
        },
      ];
    });

    return NextResponse.json(
      { invoices },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[GET /api/payments/invoices] Falha ao carregar invoices.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Não foi possível carregar as cobranças." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
