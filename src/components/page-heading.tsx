export function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <header className="mb-8 max-w-[680px]">
      <p className="mb-5 text-xs text-muted">{eyebrow}</p>
      <h1
        className="text-[clamp(2.25rem,5vw,3rem)] leading-[1.1]
          font-medium tracking-[-0.05em] text-balance"
      >
        {title}
      </h1>
      {description !== undefined && <p className="mt-5 text-muted">{description}</p>}
    </header>
  );
}
