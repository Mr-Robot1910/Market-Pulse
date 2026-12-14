import { Badge, Button, useToast } from '../components/common';
import { PageHeader, PlannedComponentsCard } from '../components/layout/PageShellCard';
import { getStoredUser } from '../utils/authStorage';

export default function ProfilePage() {
  const { showToast } = useToast();
  const user = getStoredUser() || {
    name: 'Stage 2 Preview',
    email: 'preview@marketpulse.local',
    role: 'Shell Mode',
  };

  return (
    <div>
      <PageHeader
        title="My Profile"
        subtitle="Manage your personal contact details and account password."
        roleNote="Own Profile"
      />

      <PlannedComponentsCard
        stageNote="Connected in Stage 4"
        components={[
          'Profile Edit Form (name, phone; email & role read-only)',
          'Change Password Form (currentPassword verified via bcrypt)',
          'Session / Role Summary Badge',
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Account Details</h2>
            <Badge variant="info">{user.role}</Badge>
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500">Full Name</label>
              <input
                type="text"
                defaultValue={user.name}
                disabled
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">
                Email (read-only)
              </label>
              <input
                type="email"
                value={user.email}
                readOnly
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500"
              />
            </div>
            <Button
              variant="primary"
              onClick={() => showToast('Profile update connects to PUT /api/auth/profile in Stage 4.', 'info')}
            >
              Save Profile Changes
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Change Password</h2>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500">Current Password</label>
              <input
                type="password"
                placeholder="••••••••"
                disabled
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">New Password</label>
              <input
                type="password"
                placeholder="••••••••"
                disabled
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
            <Button
              variant="secondary"
              onClick={() => showToast('Password update connects in Stage 4.', 'info')}
            >
              Update Password
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
