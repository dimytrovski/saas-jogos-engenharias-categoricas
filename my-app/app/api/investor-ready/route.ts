import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  if (action === "metrics") {
    return NextResponse.json({
      timestamp: new Date().toISOString(),
      activeUsers: Math.floor(Math.random() * 5000) + 1000,
      mrrBRL: "150000.00",
      churnRate: "1.2%"
    });
  }

  return NextResponse.json({
    status: "ready_for_investors",
    endpoints: ["/api/investor-ready?action=metrics"],
    plans: ["Starter", "Pro", "Enterprise"]
  });
}
