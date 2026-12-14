import { Badge } from '../common';

/**
 * Shared Stage 2 page header + planned-components banner used across placeholder pages.
 */
export function PageHeader({ title, subtitle, roleNote, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{title}</h1>
          {roleNote && <Badge variant="info">{roleNote}</Badge>}
        </div>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * Summarizes the components and API endpoints planned for later milestones.
 */
export function PlannedComponentsCard({ stageNote, components = [] }) {
  return (
    <div className="mb-6 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
          Stage 2 Shell Placeholder
        </p>
        {stageNote && <Badge variant="warning">{stageNote}</Badge>}
      </div>
      <p className="mt-1.5 text-xs text-amber-900/80">
        Main components planned for this view:
      </p>
      <ul className="mt-2 grid gap-1.5 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
        {components.map((item) => (
          <li key={item} className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
