import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const TABS = ['Activity Timeline', 'Contacts', 'Leads', 'Tasks', 'Campaigns'];

export default function CompanyDetailPage() {
  const { id } = useParams();
  const [activeTab, setActiveTab] = useState(TABS[0]);

  return (
    <div>
      <div className="mb-3">
        <Link
          to="/companies"
          className="text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          ← Back to Companies
        </Link>
      </div>

      <PageHeader
        title={`Company Details (${id})`}
        subtitle="Account metadata, explainable intent scoreBreakdown, and linked records."
        roleNote="Role-Tailored Actions"
        actions={
          <>
            <Button variant="secondary" size="sm" disabled>
              + Add Task
            </Button>
            <Button variant="primary" size="sm" disabled>
              + Create Lead
            </Button>
          </>
        }
      />

      <PlannedComponentsCard
        stageNote="Route Param: :id"
        components={[
          'Account Header Card (status, owner, archive/edit)',
          'Buying Intent Gauge & scoreBreakdown Panel',
          'Simulate / Log Activity Trigger',
          'Activity Timeline Tab (deduplicated eventId)',
          'Linked Contacts, Leads, Tasks & Campaigns Tabs',
        ]}
      />

      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Buying Intent Score</h2>
            <Badge variant="neutral">Pending Stage 6 Engine</Badge>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-300">— / 100</p>
          <p className="mt-1 text-xs text-slate-500">
            Score and High/Medium/Low badge populate from tracked website activities.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Score Breakdown</h2>
          <p className="mt-3 text-xs text-slate-500">
            Itemized points by event type (pricing_view, demo_request, brochure_download) and
            recency decay will render here.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4 pt-3">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === tab
                  ? 'border-amber-500 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="p-6 text-sm text-slate-500">
          Placeholder container for <strong>{activeTab}</strong> belonging to company ID{' '}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{id}</code>.
        </div>
      </div>
    </div>
  );
}
