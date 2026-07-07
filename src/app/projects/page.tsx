import AppShell from "@/components/AppShell";
import ProjectSearch from "@/components/ProjectSearch";
import ProjectHistory from "@/components/ProjectHistory";

export default function ProjectsPage() {
  return (
    <AppShell>
      <ProjectSearch />
      <ProjectHistory />
    </AppShell>
  );
}
