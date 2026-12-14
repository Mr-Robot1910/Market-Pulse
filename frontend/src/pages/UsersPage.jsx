import { useState } from 'react';
import { Badge, Button, Modal, SearchInput, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const USER_COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'role', label: 'Role' },
  { key: 'isActive', label: 'Active' },
  { key: 'actions', label: 'Actions' },
];

export default function UsersPage() {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="User Management"
        subtitle="Provision team accounts, assign roles, and toggle active access without deleting audit history."
        roleNote="Admin Only (403 on Backend)"
        actions={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            + Add User
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="RBAC Enforced in Stage 4"
        components={[
          'Admin-Only Guard + Backend 403 Enforcement',
          'Role Selector (Admin / SalesManager / SalesRep / MarketingManager)',
          'Active / Inactive Toggle (isActive)',
          'Admin Create User Modal',
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:max-w-sm">
          <SearchInput
            placeholder="Search team members..."
            value={search}
            onSearch={setSearch}
          />
        </div>
        <Badge variant="high">Restricted to Admin Role</Badge>
      </div>

      <Table
        columns={USER_COLUMNS}
        data={[]}
        page={1}
        totalPages={1}
        onPageChange={() => {}}
        emptyMessage="Team directory will load from /api/users (Admin only) in Stage 4."
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Provision Team User (Stage 4 Preview)"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setModalOpen(false);
              showToast('User provisioning connects to Stage 4 Admin API.', 'info');
            }}
          >
            Close Preview
          </Button>
        }
      >
        <p className="text-sm text-slate-600">
          Admins can create team members with an assigned role (`Admin`, `SalesManager`,
          `SalesRep`, or `MarketingManager`) and temporary password.
        </p>
      </Modal>
    </div>
  );
}
