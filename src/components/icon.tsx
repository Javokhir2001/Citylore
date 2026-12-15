type IconName = 'map' | 'chat' | 'profile' | 'arrow-right';

/** Decorative icons; the adjacent control text supplies the accessible name. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="size-6 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <use href={`/icons.svg#${name}`} />
    </svg>
  );
}
