import Link from "next/link";

export function CatalogueState({ message, action }: {
  message: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="empty-state catalogue-state">
      <p>{message}</p>
      {action && <Link className="secondary-action" href={action.href}>{action.label}</Link>}
    </div>
  );
}
