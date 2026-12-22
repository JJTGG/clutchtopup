import { NextResponse } from "next/server";

export const runtime = "nodejs";

// No verified Nexus V1 webhook contract, credentials, or enabled adapter.
// Do not acknowledge an event that cannot be safely persisted/reconciled.
export async function POST() {
  return NextResponse.json({ error: "Supplier webhook unavailable." }, { status: 503 });
}
