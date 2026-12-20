/** Kept outside MapLibre's compact control so attribution cannot collapse. */
export function MapAttribution() {
  return <div aria-label="Map attribution" className="absolute left-0 top-0 z-10 flex max-w-[calc(100%-56px)] flex-wrap items-center gap-x-3 rounded-tl-2xl border border-rule bg-paper px-2 text-xs text-ink">
    <a className="inline-flex min-h-11 items-center underline" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
    <a className="inline-flex min-h-11 items-center underline" href="https://www.openstreetmap.org/fixthemap">Report a map issue</a>
    <a className="inline-flex min-h-11 items-center underline" href="mailto:javokhirshoyusupov@gmail.com">Map support: javokhirshoyusupov@gmail.com</a>
  </div>;
}
