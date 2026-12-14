/**
 * Route-level skeleton. These pages await PostgreSQL before they can render, so without this
 * the browser just stares at a blank document until the query resolves.
 */
export default function Loading() {
  return (
    <div className="px-4 py-10 sm:px-6 lg:px-8" aria-busy="true" aria-live="polite">
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="space-y-3">
          <div className="h-8 w-56 rounded-lg bg-panel-elevated animate-pulse" />
          <div className="h-4 w-80 max-w-full rounded bg-panel animate-pulse" />
        </div>

        <div className="flex gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-9 w-24 rounded-xl bg-panel animate-pulse" />
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="overflow-hidden rounded-2xl border border-line bg-panel studio-glass"
            >
              <div className="aspect-video w-full bg-panel-elevated animate-pulse" />
              <div className="space-y-2.5 p-4">
                <div className="h-4 w-2/3 rounded bg-panel-elevated animate-pulse" />
                <div className="h-3 w-full rounded bg-panel-elevated animate-pulse" />
                <div className="flex gap-2 pt-1">
                  <div className="h-6 w-16 rounded-md bg-panel-elevated animate-pulse" />
                  <div className="h-6 w-16 rounded-md bg-panel-elevated animate-pulse" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
