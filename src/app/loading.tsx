/** A public route shell: never substitute an invented account or credit balance. */
export default function Loading() {
  return (
    <section role="status" aria-label="Opening page" className="flex flex-1 flex-col gap-6 py-8">
      <p className="text-sm text-muted">Opening your next view…</p>
      <div aria-hidden="true" className="space-y-4 animate-pulse motion-reduce:animate-none">
        <div className="h-9 w-3/4 max-w-sm rounded-sm bg-surface" />
        <div className="h-4 w-full max-w-lg rounded-sm bg-surface" />
        <div className="h-40 w-full rounded-sm border border-rule bg-surface" />
      </div>
    </section>
  );
}
