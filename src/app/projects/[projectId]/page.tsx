import ProjectHistory from "@/components/ProjectHistory";

export default async function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <ProjectHistory mode="single" projectId={projectId} />
      </div>
    </div>
  );
}
