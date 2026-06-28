import AppShell from "@/components/AppShell";
import SettingsPanel from "@/components/SettingsPanel";

export default function SettingsPage() {
  return (
    <AppShell>
      <h1 className="mb-4 text-xl font-semibold">Settings</h1>
      <SettingsPanel defaultOpen />
    </AppShell>
  );
}
