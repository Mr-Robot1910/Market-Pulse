import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Modal, SearchInput, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const CAMPAIGN_COLUMNS = [
  { key: 'name', label: 'Campaign Name' },
  { key: 'channel', label: 'Channel' },
  { key: 'minIntentScore', label: 'Min Intent' },
  { key: 'status', label: 'Status' },
  { key: 'accountCount', label: 'Accounts' },
];

export default function CampaignsPage() {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="ABM Campaigns"
        subtitle="Account-based marketing campaigns targeting high-intent jewellery prospects."
        roleNote="Marketing / Admin CRUD"
        actions={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            + New Campaign
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="Connected in Stage 7"
        components={[
          'Status & Channel Filters + SearchInput',
          'Campaigns Table (channel, minIntentScore, budget, dates)',
          'Create / Edit Campaign Modal',
          'Link to /campaigns/:id Target Account Funnel',
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:max-w-sm">
          <SearchInput
            placeholder="Search campaigns..."
            value={search}
            onSearch={setSearch}
          />
        </div>
        <Link
          to="/campaigns/preview-id"
          className="text-xs font-medium text-amber-600 hover:text-amber-500"
        >
          Preview Campaign Detail Route →
        </Link>
      </div>

      <Table
        columns={CAMPAIGN_COLUMNS}
        data={[]}
        page={1}
        totalPages={1}
        onPageChange={() => {}}
        emptyMessage="ABM campaigns will load from /api/campaigns in Stage 7."
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create ABM Campaign (Stage 7 Preview)"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setModalOpen(false);
              showToast('Campaign creation connects to Stage 7 API.', 'info');
            }}
          >
            Close Preview
          </Button>
        }
      >
        <p className="text-sm text-slate-600">
          Planned fields: Name, Description, Channel (Email, LinkedIn, Webinar, Retargeting,
          Direct), Min Intent Score threshold, Budget, Start/End Dates, and Status.
        </p>
      </Modal>
    </div>
  );
}
