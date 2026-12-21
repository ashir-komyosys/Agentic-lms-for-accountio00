import { SkeletonBlock } from "@/components/ui/primitives";

export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6" role="status" aria-busy="true">
      <span className="sr-only">Loading workspace</span>
      <SkeletonBlock className="h-20 rounded-2xl" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map(item => <SkeletonBlock key={item} className="h-24 rounded-2xl" />)}
      </div>
      <SkeletonBlock className="h-48 rounded-2xl" />
    </div>
  );
}
