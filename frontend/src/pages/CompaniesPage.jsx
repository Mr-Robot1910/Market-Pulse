import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Modal, SearchInput, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

// STAGE 2 MOCK DATA: sample placeholder rows solely to demonstrate Table, SearchInput, and pagination UI.
// Replaced by GET /api/companies in Stage 5.
const MOCK_COMPANIES = [
  {
    id: 'sample-1',
    name: 'Zaveri Jewels Pvt Ltd (Sample)',
    domain: 'zaverijewels.in',
    companySize: '51-200',
    status: 'Prospect',
    intentLevel: 'High',
  },
  {
    id: 'sample-2',
    name: 'OrnaGold Bullion Corp (Sample)',
    domain: 'ornagold.co.in',
    companySize: '201-500',
    status: 'Prospect',
    intentLevel: 'Medium',
  },
  {
    id: 'sample-3',
    name: 'Kundan Heritage Exports (Sample)',
    domain: 'kundanexports.com',
    companySize: '11-50',
    status: 'Customer',
    intentLevel: 'Low',
  },
];

const LEVEL_TONE = { High: 'high', Medium: 'medium', Low: 'low' };

export default function CompaniesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return MOCK_COMPANIES;
    return MOCK_COMPANIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.domain.toLowerCase().includes(q)
    );
  }, [searchTerm]);

  const columns = [
    { key: 'name', label: 'Company Name' },
    { key: 'domain', label: 'Domain' },
    { key: 'companySize', label: 'Size' },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <Badge variant="neutral">{row.status}</Badge>,
    },
    {
      key: 'intentLevel',
      label: 'Intent Level',
      render: (row) => (
        <Badge variant={LEVEL_TONE[row.intentLevel] || 'neutral'}>{row.intentLevel}</Badge>
      ),
    },
    {
      key: 'actions',
      label: 'Action',
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/companies/${row.id}`);
          }}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Companies"
        subtitle="Target jewellery businesses, buying-intent tiers, and account ownership."
        roleNote="All Authenticated Roles"
        actions={
          <Button variant="primary" onClick={() => setIsAddModalOpen(true)}>
            + Add Company
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="Stage 2 Mock Rows Below"
        components={[
          'Debounced SearchInput (name / domain)',
          'Intent Level, Status, Size & Archived Filters',
          'Paginated Companies Table + Intent Badges',
          'Add / Edit Company Modal',
          'Optional CSV Import Modal (Multer)',
        ]}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <SearchInput
            placeholder="Filter sample companies by name or domain..."
            onSearch={(val) => {
              setSearchTerm(val);
              setPage(1);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-slate-500">
          <Badge variant="warning">Preview: 3 clearly marked sample rows</Badge>
        </div>
      </div>

      <Table
        columns={columns}
        data={filtered}
        page={page}
        totalPages={1}
        totalItems={filtered.length}
        onPageChange={setPage}
        onRowClick={(row) => navigate(`/companies/${row.id}`)}
        emptyMessage="No sample companies match your search."
      />

      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add Target Company (Stage 5 Form Preview)"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsAddModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setIsAddModalOpen(false);
                showToast('Company creation API (POST /api/companies) connects in Stage 5.', 'info');
              }}
            >
              Save Placeholder
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          This modal will collect company name, unique domain, size, status, city/state, and
          assigned owner once the Companies backend API is built in Stage 5.
        </p>
      </Modal>
    </div>
  );
}
