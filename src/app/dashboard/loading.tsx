import { SkeletonBlock } from "@/components/ui/primitives";

export default function Loading() {
  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--background)]" role="status" aria-busy="true">
      <span className="sr-only">Loading workspace</span>
      {/* Sidebar skeleton matching fixed desktop rail */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] p-4 lg:flex lg:flex-col lg:justify-between">
        <div className="space-y-6">
          <SkeletonBlock className="h-9 w-36 rounded-xl" />
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <SkeletonBlock key={item} className="h-9 w-full rounded-xl" />
            ))}
          </div>
        </div>
        <SkeletonBlock className="h-12 w-full rounded-xl" />
      </aside>

      {/* Main content skeleton */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-16 shrink-0 border-b border-[var(--border)] bg-[var(--surface)] px-6" />
        <div className="mx-auto w-full max-w-[1440px] space-y-5 p-6">
          <SkeletonBlock className="h-16 w-72 rounded-2xl" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <SkeletonBlock key={item} className="h-24 rounded-2xl" />
            ))}
          </div>
          <SkeletonBlock className="h-64 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
