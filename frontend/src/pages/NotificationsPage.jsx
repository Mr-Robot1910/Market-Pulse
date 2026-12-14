import { Badge, Button, Table, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';

const NOTIFICATION_COLUMNS = [
  { key: 'type', label: 'Type' },
  { key: 'message', label: 'Message' },
  { key: 'createdAt', label: 'Time' },
  { key: 'isRead', label: 'Status' },
];

export default function NotificationsPage() {
  const { showToast } = useToast();

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Real-time alerts for intent spikes, lead assignments, and due tasks."
        roleNote="Own Feed Only (userId)"
        actions={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                showToast('Sample Toast: High-intent alert preview (Socket.IO connects in Stage 9).', 'info')
              }
            >
              Test Toast UI
            </Button>
            <Button variant="primary" size="sm" disabled>
              Mark All as Read
            </Button>
          </div>
        }
      />

      <PlannedComponentsCard
        stageNote="Socket.IO in Stage 9"
        components={[
          'Live Socket.IO Notification Stream',
          'All / Unread & Event Type Filters',
          'Mark as Read & Mark All as Read Actions',
          'Deep Links to Company, Lead, or Task',
        ]}
      />

      <div className="mb-4 flex items-center gap-2">
        <Badge variant="neutral">Socket.IO client installed & ready for Stage 9</Badge>
      </div>

      <Table
        columns={NOTIFICATION_COLUMNS}
        data={[]}
        page={1}
        totalPages={1}
        onPageChange={() => {}}
        emptyMessage="Your notification feed will stream from /api/notifications and Socket.IO in Stage 9."
      />
    </div>
  );
}
