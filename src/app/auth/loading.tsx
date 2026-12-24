import { SkeletonBlock } from "@/components/ui/primitives";

export default function AuthLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-6" role="status" aria-busy="true">
      <span className="sr-only">Loading page</span>
      <div className="w-full max-w-md space-y-4">
        <SkeletonBlock className="h-10 w-44 rounded-xl" />
        <SkeletonBlock className="h-72 w-full rounded-2xl" />
      </div>
    </div>
  );
}
