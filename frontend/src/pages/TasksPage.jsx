import { useState } from 'react';
import { Button, Modal, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const TASK_COLUMNS = [
  { key: 'title', label: 'Task' },
  { key: 'relatedTo', label: 'Linked Entity' },
  { key: 'priority', label: 'Priority' },
  { key: 'dueDate', label: 'Due Date' },
  { key: 'status', label: 'Status' },
];

export default function TasksPage() {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [linkTarget, setLinkTarget] = useState('company');

  return (
    <div>
      <PageHeader
        title="Tasks & Follow-Ups"
        subtitle="Manage sales and marketing follow-ups linked to either a Company or a Lead."
        roleNote="Own Tasks / Team Assign (Managers)"
        actions={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            + New Task
          </Button>
        }
      />

      <PlannedComponentsCard
        stageNote="Connected in Stage 7"
        components={[
          'My Tasks vs All Team Filter Toggle',
          'Status & Priority Filters (Pending / In Progress / Completed / Overdue)',
          'Task Checklist Table with Quick Status Toggle',
          'Create Task Modal (relatedCompany OR relatedLead radio toggle)',
        ]}
      />

      <Table
        columns={TASK_COLUMNS}
        data={[]}
        page={1}
        totalPages={1}
        onPageChange={() => {}}
        emptyMessage="Tasks will load from /api/tasks in Stage 7."
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Task (Stage 7 Preview)"
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setModalOpen(false);
              showToast('Task creation connects to Stage 7 API.', 'info');
            }}
          >
            Close Preview
          </Button>
        }
      >
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            Every task enforces the schema rule: link to <strong>either</strong> a Company or a
            Lead.
          </p>
          <div className="flex gap-4">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="taskLink"
                checked={linkTarget === 'company'}
                onChange={() => setLinkTarget('company')}
              />
              <span>Link to Company</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="taskLink"
                checked={linkTarget === 'lead'}
                onChange={() => setLinkTarget('lead')}
              />
              <span>Link to Lead</span>
            </label>
          </div>
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            Selected target type: <strong>{linkTarget}</strong> (dropdown selector populates in
            Stage 7).
          </p>
        </div>
      </Modal>
    </div>
  );
}
