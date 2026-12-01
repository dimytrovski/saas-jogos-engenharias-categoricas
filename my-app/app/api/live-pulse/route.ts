import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const channel = req.nextUrl.searchParams.get("channel")?.trim() || "public-live";
  const intervalMs = Math.min(10000, Math.max(1000, Number(req.nextUrl.searchParams.get("intervalMs")) || 3000));
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let seq = 0;
      let closed = false;

      const sendEvent = (eventType: string) => {
        if (closed) return;
        seq += 1;
        const payload = JSON.stringify({
          seq,
          channel,
          status: "active",
          ts: new Date().toISOString()
        });
        controller.enqueue(encoder.encode(`event: ${eventType}\ndata: ${payload}\n\n`));
      };

      sendEvent("connected");

      const timer = setInterval(() => {
        if (closed) {
          clearInterval(timer);
          return;
        }
        sendEvent("pulse");
      }, intervalMs);

      req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          // Stream ja encerrado
        }
      });
    }
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive"
    }
  });
}