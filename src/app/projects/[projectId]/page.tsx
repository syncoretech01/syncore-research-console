import AppShell from "@/components/AppShell";
import ProjectHistory from "@/components/ProjectHistory";

export default async function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  return (
    <AppShell>
      <ProjectHistory mode="single" projectId={projectId} />
    </AppShell>
  );
}
