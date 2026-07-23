import { NextResponse } from "next/server";
import { z } from "zod";
import { getConfig, saveConfig, reloadConfig } from "@/lib/appConfig";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SettingsSchema = z.object({
  ytDlpPath: z.string().trim().max(500).optional(),
  jinaBase: z.string().trim().max(300).optional(),
  defaultLimit: z.coerce.number().int().min(1).max(20).optional(),
  defaultSubLangs: z.string().trim().max(100).optional(),
  ollamaModel: z.string().trim().max(100).optional(),
  syncoreServices: z.string().trim().max(8000).optional(),
  emailSignature: z.string().trim().max(600).optional(),
  pageSpeedApiKey: z.string().trim().max(200).optional(),
  toolOverrides: z.record(z.string(), z.string()).optional(),
  telegramBotToken: z.string().trim().max(200).optional(),
  telegramChatId: z.string().trim().max(100).optional(),
});

export async function GET() {
  // Read fresh from disk so the Settings UI always shows the saved file.
  reloadConfig();
  return NextResponse.json({ success: true, config: getConfig() });
}

export async function POST(request: Request) {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = SettingsSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Invalid settings.",
        details: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "body"}: ${issue.message}`,
        ),
      },
      { status: 400 },
    );
  }

  try {
    const config = await saveConfig(parsed.data);
    return NextResponse.json({ success: true, config });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to save settings: ${message}` },
      { status: 500 },
    );
  }
}
