import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Users, Shield, Activity, Trash2 } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

const HEALTH_LABELS: Record<string, { label: string; percent: number }> = {
  healthy: { label: "Healthy", percent: 100 },
  warning: { label: "Warning", percent: 60 },
  error: { label: "Error", percent: 20 },
};

export default function AdminDashboard() {
  const { user } = useAuth();
  const [promoteEmail, setPromoteEmail] = useState("");
  const [showPromoteForm, setShowPromoteForm] = useState(false);

  const utils = trpc.useUtils();
  const statsQuery = trpc.admin.getStats.useQuery();
  const healthQuery = trpc.admin.healthStatus.useQuery();
  // listUsers only filters by a single role, so admins and super_admins are
  // fetched separately and merged (there are only ever a handful of these).
  const adminsQuery = trpc.admin.listUsers.useQuery({ role: "admin", limit: 100 });
  const superAdminsQuery = trpc.admin.listUsers.useQuery({ role: "super_admin", limit: 100 });

  const updateUserMutation = trpc.admin.updateUser.useMutation({
    onSuccess: () => {
      utils.admin.listUsers.invalidate();
      toast.success("Role updated");
    },
    onError: err => toast.error(err.message),
  });

  const deleteUserMutation = trpc.admin.deleteUser.useMutation({
    onSuccess: () => {
      utils.admin.listUsers.invalidate();
      toast.success("Admin removed");
    },
    onError: err => toast.error(err.message),
  });

  const searchUserQuery = trpc.admin.listUsers.useQuery(
    { search: promoteEmail, role: "all", limit: 1 },
    { enabled: false }
  );

  const isSuperAdmin = user?.role === "super_admin";

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-red-100 p-6 flex items-center justify-center">
        <Card className="p-8 max-w-md text-center">
          <Shield className="w-16 h-16 mx-auto text-red-600 mb-4" />
          <h1 className="text-2xl font-bold text-gray-800 mb-2">Access Denied</h1>
          <p className="text-gray-600">
            You do not have permission to access the admin dashboard. Only super admins can view this page.
          </p>
        </Card>
      </div>
    );
  }

  const admins = [...(adminsQuery.data?.users ?? []), ...(superAdminsQuery.data?.users ?? [])];
  const health = healthQuery.data?.lastResult?.status;
  const healthInfo = health ? HEALTH_LABELS[health] : null;

  const handlePromote = async () => {
    if (!promoteEmail.trim()) return;
    const result = await searchUserQuery.refetch();
    const found = result.data?.users[0];

    if (!found || found.email !== promoteEmail.trim()) {
      toast.error("No user found with that exact email. They need to sign up first.");
      return;
    }

    updateUserMutation.mutate({ userId: found.id, role: "admin" });
    setPromoteEmail("");
    setShowPromoteForm(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-800 mb-2">Admin Dashboard</h1>
          <p className="text-gray-600">Manage admins and monitor real-time system health</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">Total Admins</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{admins.length}</p>
              </div>
              <Shield className="w-8 h-8 text-blue-600" />
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">Total Users</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{statsQuery.data?.totalUsers.toLocaleString() ?? "—"}</p>
              </div>
              <Users className="w-8 h-8 text-green-600" />
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">Active Today</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{statsQuery.data?.activeToday.toLocaleString() ?? "—"}</p>
              </div>
              <Users className="w-8 h-8 text-purple-600" />
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">System Health</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">
                  {healthQuery.isLoading ? "—" : healthInfo ? `${healthInfo.percent}%` : "Unknown"}
                </p>
                {healthQuery.data?.lastCheck && (
                  <p className="text-xs text-gray-500 mt-1">
                    Checked {new Date(healthQuery.data.lastCheck).toLocaleTimeString()}
                  </p>
                )}
              </div>
              <Activity className={`w-8 h-8 ${health === "error" ? "text-red-600" : health === "warning" ? "text-amber-500" : "text-green-600"}`} />
            </div>
          </Card>
        </div>

        {healthQuery.data?.lastResult && healthQuery.data.lastResult.errors.length > 0 && (
          <Card className="p-4 mb-8 bg-red-50 border-red-200">
            <p className="text-sm font-semibold text-red-800 mb-1">Active issues:</p>
            {healthQuery.data.lastResult.errors.map((e, i) => (
              <p key={i} className="text-sm text-red-700">
                • {e}
              </p>
            ))}
          </Card>
        )}

        <Card className="p-6 mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Admin Management</h2>
            <Button onClick={() => setShowPromoteForm(true)} className="bg-blue-600 hover:bg-blue-700 flex items-center gap-2">
              <Shield className="w-4 h-4" />
              Promote a user to admin
            </Button>
          </div>

          {showPromoteForm && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 mb-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-4">Promote an existing user</h3>
              <p className="text-sm text-gray-600 mb-4">
                Enter the exact email of an existing account — this doesn't create a new account, it grants
                admin access to someone who's already signed up.
              </p>
              <div className="flex gap-4 mb-4">
                <Input
                  value={promoteEmail}
                  onChange={e => setPromoteEmail(e.target.value)}
                  placeholder="user@example.com"
                  type="email"
                  className="flex-1"
                />
              </div>
              <div className="flex gap-2">
                <Button onClick={handlePromote} className="bg-green-600 hover:bg-green-700" disabled={updateUserMutation.isPending}>
                  Promote
                </Button>
                <Button onClick={() => setShowPromoteForm(false)} variant="outline">
                  Cancel
                </Button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Name</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Email</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Role</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Verified</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Created</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Last Active</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {admins.map(admin => (
                  <tr key={admin.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 text-sm font-medium text-gray-800">{admin.name || "—"}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{admin.email}</td>
                    <td className="px-6 py-4 text-sm">
                      <select
                        value={admin.role}
                        onChange={e => updateUserMutation.mutate({ userId: admin.id, role: e.target.value as "admin" | "super_admin" })}
                        className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        disabled={admin.id === user?.id || updateUserMutation.isPending}
                      >
                        <option value="admin">Admin</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <Badge className={admin.emailVerified ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"}>
                        {admin.emailVerified ? "verified" : "unverified"}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{new Date(admin.createdAt).toLocaleDateString()}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      {admin.lastSignedIn ? new Date(admin.lastSignedIn).toLocaleDateString() : "Never"}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <button
                        onClick={() => {
                          if (admin.id === user?.id) {
                            toast.error("You can't remove yourself");
                            return;
                          }
                          deleteUserMutation.mutate({ userId: admin.id });
                        }}
                        disabled={admin.id === user?.id || deleteUserMutation.isPending}
                        className="p-2 hover:bg-red-100 rounded-lg text-red-600 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Remove this account entirely"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {admins.length === 0 && !adminsQuery.isLoading && (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-gray-500">
                      No other admins yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/*
          The previous version of this page had a "System Settings" panel
          (platform name, support email, max users, maintenance mode toggle)
          with a "Save Settings" button — none of it was wired to anything
          real; there's no settings table in the database. Removed rather
          than left as a fake save button. A real settings system would need
          a dedicated config table — not built yet (see MIGRATION.md).
        */}
      </div>
    </div>
  );
}
