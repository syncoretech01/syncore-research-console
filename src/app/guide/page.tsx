import { promises as fs } from "node:fs";
import path from "node:path";
import AppShell from "@/components/AppShell";
import { markdownToHtml } from "@/lib/reportLibrary";

// Read the guide file fresh on each request (it lives in the repo, not the bundle).
export const dynamic = "force-dynamic";

export default async function GuidePage() {
  let html = "";
  let error: string | null = null;
  try {
    const md = await fs.readFile(path.join(process.cwd(), "docs", "USER_GUIDE.md"), "utf8");
    html = markdownToHtml(md);
  } catch {
    error = "Guide not found (docs/USER_GUIDE.md).";
  }

  return (
    <AppShell>
      {error ? (
        <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>
      ) : (
        <article
          className="max-w-none text-sm leading-relaxed text-zinc-300 [&_a]:text-indigo-300 [&_a:hover]:underline [&_code]:rounded [&_code]:bg-zinc-800 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-zinc-100 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-zinc-100 [&_h3]:mt-6 [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-zinc-200 [&_hr]:my-6 [&_hr]:border-zinc-800 [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_pre]:my-3 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-zinc-950 [&_pre]:p-3 [&_pre]:text-xs [&_strong]:text-zinc-100 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-zinc-800 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-zinc-800 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </AppShell>
  );
}
