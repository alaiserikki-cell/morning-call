export default function Loading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="card flex items-center gap-5 p-6">
        <div className="skeleton h-20 w-20 !rounded-full" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-7 w-56" />
          <div className="skeleton h-4 w-80 max-w-full" />
        </div>
      </div>
      <p className="mt-6 text-center text-sm font-medium text-muted">Pulling the last 50 uploads, reading your products and writing your cards — usually under 30 seconds…</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-3 p-5">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton h-7 w-28" />
            <div className="skeleton h-3 w-36" />
          </div>
        ))}
      </div>
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="card space-y-4 p-6">
            <div className="skeleton h-6 w-40" />
            {[0, 1, 2].map((j) => (
              <div key={j} className="space-y-2">
                <div className="skeleton h-4 w-full" />
                <div className="flex gap-2">
                  <div className="skeleton h-20 w-36" />
                  <div className="skeleton h-20 w-36" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}
