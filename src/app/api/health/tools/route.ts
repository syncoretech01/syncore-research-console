import { NextResponse } from "next/server";
import { runCommand } from "@/lib/commandRunner";
import { resolveYtDlp, resolveOllama } from "@/lib/researchCommands";
import { getConfig } from "@/lib/appConfig";

// child_process requires the Node.js runtime; never cache health results.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ToolStatus {
  available: boolean;
  command: string;
  output: string;
  warning?: string;
}

interface ToolCheck {
  name: string;
  command: string;
  args: string[];
  /** Per-tool timeout override (yt-dlp's PyInstaller binary can be very slow). */
  timeoutMs?: number;
  /** Shown when the tool IS available (usage caveats). */
  noteWhenAvailable?: string;
  /** Shown when the tool is missing (what breaks without it). */
  noteWhenMissing?: string;
}

const HEALTH_TIMEOUT_MS = 15_000;
const YT_DLP_HEALTH_TIMEOUT_MS = 60_000;

function truncate(text: string, max = 600): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}\n...[truncated]` : trimmed;
}

export async function GET() {
  const ytDlp = resolveYtDlp();
  const usingExplicitYtDlp = ytDlp !== "yt-dlp";

  const checks: ToolCheck[] = [
    {
      name: "mcporter",
      command: "mcporter",
      args: ["--version"],
      noteWhenMissing: "Required for Exa web search.",
    },
    {
      name: "opencli",
      command: "opencli",
      args: ["--version"],
      noteWhenAvailable:
        "Reddit, Twitter/X, LinkedIn, Instagram, Facebook and YouTube search also need the OpenCLI daemon running, the Chrome extension connected, and you logged in to each site. Check the browser bridge with `opencli doctor` (see below).",
      noteWhenMissing: "Required for Reddit, Twitter/X, LinkedIn, Instagram, Facebook, and YouTube search.",
    },
    {
      name: "gh",
      command: "gh",
      args: ["--version"],
      noteWhenMissing: "Required for GitHub research. Run `gh auth login` to authenticate.",
    },
    {
      name: "yt-dlp",
      command: ytDlp,
      args: ["--version"],
      timeoutMs: YT_DLP_HEALTH_TIMEOUT_MS,
      noteWhenAvailable: usingExplicitYtDlp
        ? `Using explicit path: ${ytDlp}`
        : "Using yt-dlp from PATH (explicit path C:\\ar\\venv\\Scripts\\yt-dlp.exe not found).",
      noteWhenMissing: "Required for YouTube transcripts.",
    },
    {
      name: "curl.exe",
      command: "curl.exe",
      args: ["--version"],
      noteWhenMissing: "Required for the webpage reader.",
    },
    { name: "node", command: "node", args: ["--version"] },
    { name: "npm", command: "npm", args: ["--version"] },
    {
      name: "ollama",
      command: resolveOllama(),
      args: ["--version"],
      noteWhenAvailable: getConfig().ollamaModel
        ? `Local analysis model: ${getConfig().ollamaModel}`
        : "Optional — set a model in Settings (e.g. llama3.1:8b) to enable local analysis.",
      noteWhenMissing: "Optional — install Ollama for local AI analysis (no cloud).",
    },
  ];

  const entries = await Promise.all(
    checks.map(async (check): Promise<[string, ToolStatus]> => {
      const result = await runCommand(
        { command: check.command, args: check.args, label: check.name },
        { timeoutMs: check.timeoutMs ?? HEALTH_TIMEOUT_MS },
      );
      const available = result.success;
      const output = truncate(result.stdout || result.stderr || result.error || "");
      const warning = available ? check.noteWhenAvailable : check.noteWhenMissing;

      return [
        check.name,
        {
          available,
          command: `${check.command} ${check.args.join(" ")}`.trim(),
          output,
          ...(warning ? { warning } : {}),
        },
      ];
    }),
  );

  return NextResponse.json({
    success: true,
    tools: Object.fromEntries(entries),
  });
}
