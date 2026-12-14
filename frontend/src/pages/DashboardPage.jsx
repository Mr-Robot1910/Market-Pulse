import { Badge, Button, Table } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const KPI_SLOTS = [
  { label: 'Total Active Companies', source: 'Companies count (non-archived)' },
  { label: 'High-Intent Accounts', source: 'intentLevel = High' },
  { label: 'Open Leads Pipeline', source: 'Sum of estimatedValue' },
  { label: 'Pending / Overdue Tasks', source: 'Tasks aggregation' },
];

const HOT_ACCOUNT_COLUMNS = [
  { key: 'name', label: 'Company' },
  { key: 'intentScore', label: 'Score' },
  { key: 'intentLevel', label: 'Level' },
  { key: 'status', label: 'Status' },
];

export default function DashboardPage() {
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Account-based sales and buying-intent overview (numbers populated from MongoDB aggregations in Stage 8)."
        roleNote="Authenticated (Role-Scoped)"
        actions={
          <Button variant="secondary" size="sm" disabled>
            Date Range: Last 30 Days
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="No Hardcoded KPIs"
        components={[
          'KPI Summary Cards (MongoDB $group)',
          'Intent Distribution Donut Chart (Recharts)',
          'Weekly Activity Trend Area Chart (Recharts)',
          'Lead Pipeline Funnel Bar Chart (Recharts)',
          'Top Hot Accounts Table (linked to /companies/:id)',
          'Upcoming Tasks & Alerts Strip',
        ]}
      />

      {/* KPI slots intentionally show "—" instead of hardcoded numbers */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {KPI_SLOTS.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {kpi.label}
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-300">—</p>
            <p className="mt-1 text-xs text-slate-400">{kpi.source} (Stage 8)</p>
          </div>
        ))}
      </div>

      {/* Chart containers ready for Recharts ResponsiveContainer in Stage 8 */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div className="flex h-64 flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Intent Distribution</h2>
            <Badge variant="neutral">Recharts Pie/Donut</Badge>
          </div>
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
            Awaiting live aggregation data (High / Medium / Low)
          </div>
        </div>

        <div className="flex h-64 flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Weekly Activity Trend</h2>
            <Badge variant="neutral">Recharts AreaChart</Badge>
          </div>
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
            Awaiting live activity series (Pricing vs Demo vs Page Views)
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex h-64 flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Lead Pipeline Funnel</h2>
            <Badge variant="neutral">Recharts BarChart</Badge>
          </div>
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
            Awaiting live lead stage counts (New → Won)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Top Hot Accounts</h2>
            <Badge variant="high">Sorted by intentScore</Badge>
          </div>
          <Table
            columns={HOT_ACCOUNT_COLUMNS}
            data={[]}
            emptyMessage="Top hot accounts will load from /api/analytics/dashboard in Stage 8."
          />
        </div>
      </div>
    </div>
  );
}
