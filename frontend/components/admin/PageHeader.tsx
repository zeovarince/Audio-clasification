import Link from "next/link";
import { AdminIcon } from "./icons";

export function PageHeader({
  title,
  breadcrumb,
  description,
  eyebrow = false,
}: {
  title: string;
  breadcrumb: string[];
  description?: string;
  eyebrow?: boolean;
}) {
  return (
    <header className="adm-page-header">
      <div>
        {eyebrow && <div className="eyebrow adm-eyebrow">ADMIN</div>}
        <div className="adm-breadcrumb">{breadcrumb.join("  /  ")}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="adm-header-actions">
        <Link className="btn-ghost" href="/" target="_blank" rel="noreferrer">
          <AdminIcon name="external" size={16} />
          Lihat Dashboard
        </Link>
      </div>
    </header>
  );
}
