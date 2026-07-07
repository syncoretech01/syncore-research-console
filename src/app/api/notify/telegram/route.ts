import { NextResponse } from "next/server";
import { sendTelegram } from "@/lib/notify";

// curl execution requires the Node.js runtime; never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { text } → push the text to the configured Telegram chat. */
export async function POST(request: Request) {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const text = typeof (body as { text?: unknown })?.text === "string" ? (body as { text: string }).text : "";
  if (!text.trim()) {
    return NextResponse.json({ success: false, error: "text is required." }, { status: 400 });
  }
  const res = await sendTelegram(text);
  return NextResponse.json(
    { success: res.ok, error: res.error },
    { status: res.ok ? 200 : 400 },
  );
}
