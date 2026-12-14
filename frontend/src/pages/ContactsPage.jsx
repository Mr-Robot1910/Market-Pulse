import { useState } from 'react';
import { Button, Modal, SearchInput, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const CONTACT_COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'jobTitle', label: 'Job Title' },
  { key: 'company', label: 'Company' },
  { key: 'email', label: 'Email' },
  { key: 'isPrimary', label: 'Primary' },
];

export default function ContactsPage() {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Contacts"
        subtitle="Decision-makers (owners, finance heads, inventory & IT leads) linked to target companies."
        roleNote="Sales CRUD / Marketing Read"
        actions={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            + Add Contact
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="Connected in Stage 5"
        components={[
          'Searchable Contacts Table (name / email / jobTitle)',
          'Company Filter Dropdown',
          'Primary Contact Badge (isPrimary)',
          'Add / Edit Contact Modal',
        ]}
      />

      <div className="mb-4 max-w-sm">
        <SearchInput
          placeholder="Search contacts (API wired in Stage 5)..."
          value={search}
          onSearch={setSearch}
        />
      </div>

      <Table
        columns={CONTACT_COLUMNS}
        data={[]}
        page={1}
        totalPages={1}
        onPageChange={() => {}}
        emptyMessage="Contacts will load from /api/contacts in Stage 5."
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Contact (Stage 5 Preview)"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setModalOpen(false);
              showToast('Contact creation connects to Stage 5 API.', 'info');
            }}
          >
            Close Preview
          </Button>
        }
      >
        <p className="text-sm text-slate-600">
          Form fields planned: Company selector, First & Last Name, Email, Phone, Job Title,
          Department, LinkedIn URL, and Primary Contact toggle.
        </p>
      </Modal>
    </div>
  );
}
