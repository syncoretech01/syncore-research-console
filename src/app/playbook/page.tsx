import { promises as fs } from "node:fs";
import path from "node:path";
import AppShell from "@/components/AppShell";
import PlaybookView from "@/components/PlaybookView";
import { markdownToHtml } from "@/lib/reportLibrary";

// Read the playbook file fresh on each request (it lives in the repo, not the bundle).
export const dynamic = "force-dynamic";

export default async function PlaybookPage() {
  let html = "";
  let error: string | null = null;
  try {
    const md = await fs.readFile(path.join(process.cwd(), "docs", "SYNCORE_PLAYBOOK.md"), "utf8");
    html = markdownToHtml(md);
  } catch {
    error = "Playbook not found (docs/SYNCORE_PLAYBOOK.md).";
  }

  return (
    <AppShell>
      {error ? (
        <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>
      ) : (
        <PlaybookView html={html} />
      )}
    </AppShell>
  );
}
