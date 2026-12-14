import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Modal, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const CAMPAIGN_ACCOUNT_COLUMNS = [
  { key: 'company', label: 'Company' },
  { key: 'intentScore', label: 'Intent Score' },
  { key: 'status', label: 'Campaign Status' },
  { key: 'lastEngagementAt', label: 'Last Engaged' },
];

export default function CampaignDetailPage() {
  const { id } = useParams();
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div>
      <div className="mb-3">
        <Link
          to="/campaigns"
          className="text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          ← Back to Campaigns
        </Link>
      </div>

      <PageHeader
        title={`Campaign Details (${id})`}
        subtitle="Manage targeted accounts, engagement funnel states, and minIntentScore qualification."
        roleNote="Marketing / Admin Manage"
        actions={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            + Add Qualifying Accounts
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="Route Param: :id"
        components={[
          'Campaign Header & Lifecycle Status Controls',
          'CampaignAccounts Funnel Counters (Targeted / Engaged / Converted / OptedOut)',
          'Add Qualifying Accounts Modal (filters by minIntentScore)',
          'Inline CampaignAccount Status Dropdown',
        ]}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {['Targeted', 'Engaged', 'Converted', 'OptedOut'].map((label) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-300">—</p>
          </div>
        ))}
      </div>

      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">Targeted Accounts</h2>
        <Badge variant="neutral">Compound Unique (campaignId + companyId)</Badge>
      </div>

      <Table
        columns={CAMPAIGN_ACCOUNT_COLUMNS}
        data={[]}
        page={1}
        totalPages={1}
        onPageChange={() => {}}
        emptyMessage="Campaign accounts will load from /api/campaigns/:id/accounts in Stage 7."
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Qualifying Accounts (Stage 7 Preview)"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setModalOpen(false);
              showToast('Qualifying account selector connects in Stage 7.', 'info');
            }}
          >
            Close Preview
          </Button>
        }
      >
        <p className="text-sm text-slate-600">
          In Stage 7, this modal auto-suggests non-archived companies whose{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">intentScore</code> meets or
          exceeds the campaign&apos;s <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">minIntentScore</code>.
        </p>
      </Modal>
    </div>
  );
}
