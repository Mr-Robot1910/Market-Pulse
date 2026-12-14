import { useState } from 'react';
import { Badge, Button, Modal, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const STAGES = ['New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];

const LEAD_COLUMNS = [
  { key: 'title', label: 'Lead Title' },
  { key: 'company', label: 'Company' },
  { key: 'status', label: 'Stage' },
  { key: 'estimatedValue', label: 'Est. Value' },
  { key: 'followUpDate', label: 'Follow-Up' },
];

export default function LeadsPage() {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState('board');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Leads Pipeline"
        subtitle="Track qualified jewellery ERP opportunities from initial outreach to Won/Lost."
        roleNote="Role-Scoped Pipeline"
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <Button
                size="sm"
                variant={viewMode === 'board' ? 'primary' : 'ghost'}
                onClick={() => setViewMode('board')}
              >
                Board
              </Button>
              <Button
                size="sm"
                variant={viewMode === 'table' ? 'primary' : 'ghost'}
                onClick={() => setViewMode('table')}
              >
                Table
              </Button>
            </div>
            <Button variant="primary" onClick={() => setModalOpen(true)}>
              + New Lead
            </Button>
          </>
        }
      />

      <PlannedComponentsCard
        stageNote="Connected in Stage 7"
        components={[
          'Kanban / Table View Toggle',
          '7-Stage Lead Pipeline Columns',
          'Slide-Over Lead Detail Drawer (value, close date, notes)',
          'Create Lead Modal (companyId + optional contactId)',
        ]}
      />

      {viewMode === 'board' ? (
        <div className="grid gap-3 overflow-x-auto pb-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {STAGES.map((stage) => (
            <div
              key={stage}
              className="min-h-[180px] rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">{stage}</span>
                <Badge variant="neutral" size="sm">
                  0
                </Badge>
              </div>
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-400">
                Stage 7 leads
              </p>
            </div>
          ))}
        </div>
      ) : (
        <Table
          columns={LEAD_COLUMNS}
          data={[]}
          page={1}
          totalPages={1}
          onPageChange={() => {}}
          emptyMessage="Leads pipeline data will load from /api/leads in Stage 7."
        />
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Lead (Stage 7 Preview)"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setModalOpen(false);
              showToast('Lead creation connects to Stage 7 API.', 'info');
            }}
          >
            Close Preview
          </Button>
        }
      >
        <p className="text-sm text-slate-600">
          Planned fields: Title, Company, Primary Contact, Source, Estimated Value, Expected Close
          Date, Follow-Up Date, and Assigned Sales Rep.
        </p>
      </Modal>
    </div>
  );
}
