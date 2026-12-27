import Link from "next/link";

export function SectionHeading({ id, title, description, action }: {
  id: string;
  title: string;
  description?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="section-heading">
      <div>
        <h2 id={id}>{title}</h2>
        {description && <p className="section-description">{description}</p>}
      </div>
      {action && <Link href={action.href} className="section-link">{action.label} <span aria-hidden="true">→</span></Link>}
    </div>
  );
}
