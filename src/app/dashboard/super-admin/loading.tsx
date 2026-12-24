import { SkeletonBlock } from "@/components/ui/primitives";

export default function WorkspaceContentLoading() {
  return (
    <div className="space-y-5" role="status" aria-busy="true">
      <span className="sr-only">Loading workspace</span>
      <SkeletonBlock className="h-14 w-64 rounded-2xl" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <SkeletonBlock key={item} className="h-24 rounded-2xl" />
        ))}
      </div>
      <SkeletonBlock className="h-64 rounded-2xl" />
    </div>
  );
}
