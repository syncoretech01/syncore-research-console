"use client";

/**
 * Renders the Syncore playbook markdown (pre-converted to HTML on the server) with
 * a "Save as PDF" button. Print styles flip the dark theme to a clean white page
 * and hide the app chrome so Ctrl/Cmd+P → Save as PDF produces a shareable doc.
 */
const ARTICLE_CLASS =
  "print-doc max-w-none text-sm leading-relaxed text-zinc-300 [&_a]:text-indigo-300 [&_a:hover]:underline [&_code]:rounded [&_code]:bg-zinc-800 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-zinc-100 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-zinc-100 [&_h3]:mt-6 [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-zinc-200 [&_hr]:my-6 [&_hr]:border-zinc-800 [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_pre]:my-3 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-zinc-950 [&_pre]:p-3 [&_pre]:text-xs [&_strong]:text-zinc-100 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-zinc-800 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-zinc-800 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6";

const PRINT_CSS = `
@media print {
  aside { display: none !important; }
  html, body, main { background: #ffffff !important; }
  .no-print { display: none !important; }
  .print-doc, .print-doc * { color: #111827 !important; }
  .print-doc a { color: #1d4ed8 !important; }
  .print-doc pre, .print-doc code { background: #f3f4f6 !important; }
  .print-doc th, .print-doc td { border-color: #cbd5e1 !important; }
  .print-doc h1, .print-doc h2, .print-doc h3, .print-doc strong { color: #000000 !important; }
  .print-doc h2 { page-break-after: avoid; }
  .print-doc table, .print-doc pre { page-break-inside: avoid; }
}
`;

export default function PlaybookView({ html }: { html: string }) {
  return (
    <>
      <style>{PRINT_CSS}</style>
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold">Syncore Lead-Gen & Research Playbook</h1>
          <p className="text-sm text-zinc-400">
            How Syncore uses this tool for its own lead generation and research.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500"
        >
          Save as PDF
        </button>
      </div>
      <article className={ARTICLE_CLASS} dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}
