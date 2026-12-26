import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Dotis Admin Dashboard" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: AdminDashboardPage,
});

function AdminDashboardPage() {
  return (
    <main className="fixed inset-0 z-[100] h-[100dvh] w-screen overflow-hidden bg-[#f7f4ed]">
      <iframe
        title="Dotis Admin Dashboard"
        src="/admin-dashboard/index.html"
        className="h-full w-full border-0"
        loading="eager"
      />
    </main>
  );
}
