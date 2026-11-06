export default function Loading() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="card flex items-center gap-5 p-6">
        <div className="skeleton h-16 w-16" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-7 w-56" />
          <div className="skeleton h-4 w-80 max-w-full" />
        </div>
      </div>
      <p className="mt-6 text-center text-sm font-medium text-muted">Reading store reviews, YouTube and public pages, then writing hypotheses. This can take up to a minute…</p>
      <div className="mt-6 space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card space-y-3 p-6">
            <div className="skeleton h-6 w-48" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-2/3" />
          </div>
        ))}
      </div>
    </main>
  );
}
