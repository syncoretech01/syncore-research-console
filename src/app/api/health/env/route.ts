import { existsSync } from "node:fs";
import { NextResponse } from "next/server";
import { resolveExecutableInfo } from "@/lib/commandRunner";
import { resolveYtDlp } from "@/lib/researchCommands";
import { getConfig, reloadConfig, CONFIG_FILE_PATH } from "@/lib/appConfig";

// child_process / fs require the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YT_DLP_EXPLICIT_PATH = "C:\\ar\\venv\\Scripts\\yt-dlp.exe";
const RESEARCH_ROOT = "C:\\research";

const TOOLS = ["mcporter", "opencli", "gh", "curl.exe", "node", "npm"];

export async function GET() {
  reloadConfig(); // reflect the saved config file
  const resolved: Record<string, ReturnType<typeof resolveExecutableInfo>> = {};
  for (const tool of TOOLS) {
    resolved[tool] = resolveExecutableInfo(tool);
  }
  // yt-dlp uses the explicit venv path when present.
  resolved["yt-dlp"] = resolveExecutableInfo(resolveYtDlp());

  return NextResponse.json({
    success: true,
    cwd: process.cwd(),
    path: process.env.PATH ?? "",
    pathext: process.env.PATHEXT ?? "",
    resolved,
    checks: {
      ytDlpExplicitPath: YT_DLP_EXPLICIT_PATH,
      ytDlpExplicitExists: existsSync(YT_DLP_EXPLICIT_PATH),
      researchRoot: RESEARCH_ROOT,
      researchRootExists: existsSync(RESEARCH_ROOT),
      configFile: CONFIG_FILE_PATH,
      configExists: existsSync(CONFIG_FILE_PATH),
    },
    config: getConfig(),
  });
}
