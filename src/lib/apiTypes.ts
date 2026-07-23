/**
 * Single source of truth for the HTTP API contract (request/response shapes),
 * shared by the server route handlers and the client UI.
 *
 * Pure types only — every import is `import type` and is erased at build time, so
 * importing this into a client component never bundles the Node-dependent libs.
 */
import type { ProjectSummary, FileInfo, ProjectPrompts } from "./projectHistory";
import type { AnalysisOutputMeta, OutputType } from "./analysisOutputs";
import type { ReportMeta, ReportType, ReportStyle } from "./reportLibrary";
import type { BusinessProfile } from "./businessProfile";
import type { SiteSignals } from "./siteSignals";
import type { PromptType } from "./sourcePack";
import type { SearchHit, SearchResult } from "./projectSearch";
import type { ResearchQuality, QualityCheck, QualityStatus } from "./researchQuality";

export type {
  ProjectSummary,
  FileInfo,
  ProjectPrompts,
  AnalysisOutputMeta,
  OutputType,
  ReportMeta,
  ReportType,
  ReportStyle,
  PromptType,
  SearchHit,
  SearchResult,
  ResearchQuality,
  QualityCheck,
  QualityStatus,
};

// ---- Health ----
export interface ToolStatus {
  available: boolean;
  command: string;
  output: string;
  warning?: string;
}
export interface HealthResponse {
  success: boolean;
  tools: Record<string, ToolStatus>;
}

// ---- Research run ----
export interface StepResult {
  channel: string;
  label: string;
  command: string;
  success: boolean;
  exitCode: number | null;
  durationMs: number;
  stdoutPreview: string;
  stderrPreview: string;
  file?: string;
  error?: string;
  warning?: string;
}
export interface RunPrompts {
  master: string;
  strategy: string;
  coldEmail: string;
  creativeHooks: string;
}
export interface RunResponse {
  success: boolean;
  folder?: string;
  results?: StepResult[];
  files?: string[];
  prompts?: RunPrompts;
  generatedAnalysisPrompt?: string;
  error?: string;
  details?: string[];
}

// ---- Projects ----
export interface ProjectsResponse {
  success: boolean;
  projects?: ProjectSummary[];
  error?: string;
}

export interface SearchResponse {
  success: boolean;
  results?: SearchResult[];
  query?: string;
  error?: string;
}

export interface TagsResponse {
  success: boolean;
  tags?: string[];
  error?: string;
  details?: string[];
}

export interface QualityResponse {
  success: boolean;
  quality?: ResearchQuality;
  error?: string;
}
export interface ProjectDetailResponse {
  success: boolean;
  project?: ProjectSummary;
  metadata?: Record<string, unknown> | null;
  rawFiles?: FileInfo[];
  cleanFiles?: FileInfo[];
  reportFiles?: FileInfo[];
  prompts?: ProjectPrompts;
  error?: string;
}

// ---- Prospect mode ----
export interface ProspectResponse {
  success: boolean;
  projectId?: string;
  folder?: string;
  results?: StepResult[];
  files?: string[];
  prompts?: RunPrompts;
  sourcePack?: string;
  sourcePackPath?: string;
  filesIncluded?: string[];
  truncatedFiles?: string[];
  error?: string;
  details?: string[];
  // Full-site email-sequence flow (emailSequence: true).
  mode?: "prospect-email-sequence";
  pagesCrawled?: number;
  siteFileRel?: string;
  profile?: BusinessProfile;
  signals?: SiteSignals;
  serviceToOffer?: string;
  serviceRationale?: string;
  gapHook?: string;
  emailSequence?: string | null;
  emailFileRel?: string;
  emailWarning?: string;
}

// ---- Source pack ----
export interface SourcePackResponse {
  success: boolean;
  sourcePack?: string;
  sourcePackPath?: string;
  filesIncluded?: string[];
  truncatedFiles?: string[];
  error?: string;
  details?: string[];
}

// ---- Analysis outputs ----
export interface AnalysisOutputsResponse {
  success: boolean;
  outputs?: AnalysisOutputMeta[];
  error?: string;
}
export interface SaveOutputResponse {
  success: boolean;
  output?: AnalysisOutputMeta;
  savedPath?: string;
  error?: string;
  details?: string[];
}
export interface OutputContentResponse {
  success: boolean;
  output?: AnalysisOutputMeta;
  content?: string;
  error?: string;
}
export interface FinalReportResponse {
  success: boolean;
  finalReportPath?: string;
  finalReportContent?: string;
  includedOutputs?: AnalysisOutputMeta[];
  error?: string;
  details?: string[];
}

// ---- Report library ----
export interface ReportsResponse {
  success: boolean;
  reports?: ReportMeta[];
  error?: string;
}
export interface ReportContentResponse {
  success: boolean;
  report?: ReportMeta;
  content?: string;
  error?: string;
}
export interface PrintHtmlResponse {
  success: boolean;
  htmlPath?: string;
  htmlContent?: string;
  error?: string;
  details?: string[];
}
