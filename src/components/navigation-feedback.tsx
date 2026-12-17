import { Icon } from './icon';

type DestinationIcon = 'map' | 'chat' | 'profile';

/** Keep the destination label and icon footprint stable while navigation waits. */
export function NavigationFeedback({ label, icon, pending }: {
  label: string;
  icon: DestinationIcon;
  pending: boolean;
}) {
  return (
    <>
      {pending ? (
        <span
          aria-hidden="true"
          className="size-6 shrink-0 animate-spin rounded-full border-2 border-rule
            border-t-ink motion-reduce:animate-none"
        />
      ) : <Icon name={icon} />}
      <span aria-busy={pending || undefined}>{label}</span>
      {pending && <span role="status" className="sr-only">Opening {label}…</span>}
    </>
  );
}
