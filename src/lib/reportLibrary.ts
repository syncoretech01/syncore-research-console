/**
 * Report Library + print-friendly HTML export.
 *
 * Lists the markdown reports directly inside a project's `reports` folder
 * (final reports, source packs, prompt files), reads them, and converts a
 * selected report into a clean standalone HTML document for browser printing /
 * Save as PDF. Read/write scoped to the project's `reports` folder; reuses the
 * Project History safety helpers. The `analysis-outputs` subfolder is NOT listed
 * here — it has its own section.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveProjectPath, getProjectDetail } from "./projectHistory";
import { isInside, isValidSegment } from "./pathSafety";
import { metaString, escapeHtml } from "./text";
import { slugify, timestamp } from "./fileUtils";
import { modeLabel, serviceLabel } from "./researchModes";
import { CHANNEL_LABELS, type Channel } from "./researchCommands";

export type ReportType = "final-report" | "source-pack" | "prompt" | "other";
export type ReportStyle = "internal" | "client";

export interface ReportMeta {
  id: string;
  filename: string;
  relativePath: string;
  type: ReportType;
  title: string;
  size: number;
  modifiedAt: string;
}

const PROMPT_FILES = new Set([
  "analysis-prompt.md",
  "strategy-analysis-prompt.md",
  "cold-email-prompt.md",
  "creative-hooks-prompt.md",
]);

/** A report id is a bare filename used as an index key — reject path chars. */
export const isValidReportId = isValidSegment;

function reportsDir(projectRoot: string): string {
  return path.join(projectRoot, "reports");
}

function classify(name: string): ReportType {
  if (name.startsWith("final-report-")) return "final-report";
  if (name.startsWith("ai-source-pack-")) return "source-pack";
  if (PROMPT_FILES.has(name)) return "prompt";
  return "other";
}

/** Read the first chunk of a file (enough to find the title heading). */
async function readHead(file: string, bytes = 2048): Promise<string> {
  let handle: Awaited<ReturnType<typeof fs.open>> | null = null;
  try {
    handle = await fs.open(file, "r");
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch {
    return "";
  } finally {
    if (handle) await handle.close();
  }
}

function extractTitle(content: string): string {
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const heading = trimmed.match(/^#{1,6}\s+(.*)$/);
    if (heading) return heading[1].trim();
    return trimmed; // first non-empty, non-heading line
  }
  return "";
}

/** List report markdown files (newest first). Returns null for invalid project id. */
export async function listReports(projectId: string): Promise<ReportMeta[] | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;

  const dir = reportsDir(projectRoot);
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const reports: ReportMeta[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue; // skips the analysis-outputs/ subfolder
    if (!entry.name.toLowerCase().endsWith(".md")) continue;

    const full = path.join(dir, entry.name);
    let stat;
    try {
      stat = await fs.stat(full);
    } catch {
      continue;
    }
    const head = await readHead(full);
    reports.push({
      id: entry.name,
      filename: entry.name,
      relativePath: path.relative(projectRoot, full),
      type: classify(entry.name),
      title: extractTitle(head) || entry.name,
      size: stat.size,
      modifiedAt: stat.mtime.toISOString(),
    });
  }

  return reports.sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
}

export interface ReportContent {
  report: ReportMeta;
  content: string;
}

export async function getReport(projectId: string, reportId: string): Promise<ReportContent | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;

  const reports = await listReports(projectId);
  if (!reports) return null;
  const report = reports.find((r) => r.id === reportId);
  if (!report) return null;

  const dir = reportsDir(projectRoot);
  const filePath = path.resolve(projectRoot, report.relativePath);
  if (!isInside(dir, filePath)) return null;

  try {
    const content = await fs.readFile(filePath, "utf8");
    return { report, content };
  } catch {
    return null;
  }
}

// ---- Markdown -> HTML (small, dependency-free, safe) ----

function inline(text: string): string {
  let s = escapeHtml(text);
  // [label](url) -> link (label/url already escaped, so this is injection-safe).
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return s;
}

/** Split a GFM table row into trimmed cells (drops the outer pipes). */
function tableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

/** True for a GFM header separator row like `| --- | :--: |`. */
function isTableSeparator(line: string): boolean {
  if (!line.includes("|") || !line.includes("-")) return false;
  const cells = tableCells(line);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

/** Convert a small markdown subset to safe HTML (headings, lists, tables, links, code). Exported for tests. */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const html: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let listType: "ul" | "ol" | null = null;

  const closeList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      if (!inCode) {
        closeList();
        inCode = true;
        codeBuf = [];
      } else {
        html.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (trimmed === "") {
      closeList();
      continue;
    }

    // GFM table: a pipe row immediately followed by a separator row.
    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeList();
      const header = tableCells(trimmed);
      i += 2; // consume the header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(tableCells(lines[i]));
        i++;
      }
      i--; // the for-loop will re-increment
      const thead = `<thead><tr>${header.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      html.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      closeList();
      html.push("<hr/>");
      continue;
    }

    const bullet = trimmed.match(/^[-*+]\s+(.*)$/);
    if (bullet) {
      if (listType !== "ul") {
        closeList();
        html.push("<ul>");
        listType = "ul";
      }
      html.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }

    const ordered = trimmed.match(/^\d+\.\s+(.*)$/);
    if (ordered) {
      if (listType !== "ol") {
        closeList();
        html.push("<ol>");
        listType = "ol";
      }
      html.push(`<li>${inline(ordered[1])}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${inline(trimmed)}</p>`);
  }

  if (inCode) html.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
  closeList();
  return html.join("\n");
}

function buildMetaHtml(detail: Awaited<ReturnType<typeof getProjectDetail>>): string {
  const project = detail?.project;
  if (!project) return "";
  const services = project.serviceFocus.length
    ? project.serviceFocus.map(serviceLabel).join(", ")
    : "—";
  const channels = project.channels.length
    ? project.channels.map((c) => CHANNEL_LABELS[c as Channel] ?? c).join(", ")
    : "—";
  const exclusions = metaString(detail?.metadata ?? null, "exclusions");

  const rows: [string, string][] = [
    ["Project name", project.projectName || "—"],
    ["Research mode", project.researchMode ? modeLabel(project.researchMode) : "—"],
    ["Base topic", project.baseTopic || "—"],
    ["Market", project.market || "—"],
    ["ICP", project.icp || "—"],
    ["Service focus", services],
    ["Exclusions", exclusions || "—"],
    ["Selected channels", channels],
  ];
  const dl = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join("\n");
  return `<dl class="meta">\n${dl}\n</dl>`;
}

function renderHtmlDoc(
  title: string,
  style: ReportStyle,
  metaBlock: string,
  bodyHtml: string,
): string {
  const dateStr = new Date().toLocaleString();
  const subtitle =
    style === "client" ? "Prepared by Syncore Tech" : "Syncore Tech — Internal Report";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { background: #ffffff; color: #111111; font-family: Georgia, "Times New Roman", serif; line-height: 1.6; margin: 0; padding: 40px 20px; }
  .page { max-width: 900px; margin: 0 auto; }
  header.report-head { border-bottom: 2px solid #111111; padding-bottom: 16px; margin-bottom: 28px; }
  .brand { font-family: Arial, Helvetica, sans-serif; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: #555555; }
  h1 { font-size: 30px; margin: 6px 0 4px; }
  .gen-date { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #666666; }
  dl.meta { background: #f6f6f6; border: 1px solid #e2e2e2; border-radius: 6px; padding: 14px 18px; margin-bottom: 28px; font-family: Arial, Helvetica, sans-serif; font-size: 13px; }
  dl.meta dt { font-weight: bold; color: #333333; }
  dl.meta dd { margin: 0 0 6px; color: #444444; }
  h2 { font-size: 22px; margin-top: 32px; border-bottom: 1px solid #dddddd; padding-bottom: 4px; }
  h3 { font-size: 18px; margin-top: 24px; }
  h4, h5, h6 { font-size: 15px; margin-top: 18px; }
  p { margin: 10px 0; }
  ul, ol { margin: 10px 0 10px 24px; }
  li { margin: 4px 0; }
  pre { background: #f4f4f4; border: 1px solid #e2e2e2; border-radius: 6px; padding: 12px; overflow: auto; font-family: "Courier New", monospace; font-size: 13px; white-space: pre-wrap; word-wrap: break-word; }
  code { font-family: "Courier New", monospace; background: #f0f0f0; padding: 1px 4px; border-radius: 3px; }
  pre code { background: none; padding: 0; }
  hr { border: none; border-top: 1px solid #cccccc; margin: 24px 0; }
  footer.report-foot { margin-top: 40px; border-top: 1px solid #dddddd; padding-top: 12px; font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #888888; }
  @media print {
    body { padding: 0; }
    .page { max-width: none; }
    @page { margin: 18mm; }
    h2, h3 { page-break-after: avoid; }
    pre, li { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <div class="page">
    <header class="report-head">
      <div class="brand">Syncore Tech</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="gen-date">${escapeHtml(subtitle)} · Generated ${escapeHtml(dateStr)}</div>
    </header>
    ${metaBlock}
    <main>
${bodyHtml}
    </main>
    <footer class="report-foot">Syncore Research Console · Local report export</footer>
  </div>
</body>
</html>
`;
}

export interface PrintHtmlOptions {
  title?: string;
  reportStyle: ReportStyle;
  includeMetadata: boolean;
}

export interface PrintHtmlResult {
  htmlPath: string;
  htmlContent: string;
}

/** Build + save a print-friendly HTML version of a report. */
export async function buildPrintHtml(
  projectId: string,
  reportId: string,
  options: PrintHtmlOptions,
): Promise<PrintHtmlResult | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;

  const got = await getReport(projectId, reportId);
  if (!got) return null;

  const title = options.title?.trim() || got.report.title || got.report.filename;
  const metaBlock = options.includeMetadata
    ? buildMetaHtml(await getProjectDetail(projectId))
    : "";
  const bodyHtml = markdownToHtml(got.content);
  const html = renderHtmlDoc(title, options.reportStyle, metaBlock, bodyHtml);

  const base = options.title?.trim() || got.report.filename.replace(/\.md$/i, "");
  const safe = slugify(base) || "report";
  const htmlPath = path.join(reportsDir(projectRoot), `print-${safe}-${timestamp()}.html`);
  await fs.mkdir(reportsDir(projectRoot), { recursive: true });
  await fs.writeFile(htmlPath, html, "utf8");

  return { htmlPath, htmlContent: html };
}
