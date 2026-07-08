import React, { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Users, Shield, Settings, Plus, Trash2, Edit2 } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";

interface Admin {
  id: number;
  name: string;
  email: string;
  role: "admin" | "super_admin";
  createdAt: string;
  lastActive: string;
  status: "active" | "inactive";
}

interface AdminStats {
  totalAdmins: number;
  totalUsers: number;
  activeUsers: number;
  systemHealth: number;
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const [admins, setAdmins] = useState<Admin[]>([
    {
      id: 1,
      name: "Wail Mohammed",
      email: "wailafmohammed@gmail.com",
      role: "super_admin",
      createdAt: "2026-06-02",
      lastActive: "2026-07-05",
      status: "active",
    },
  ]);

  const [showNewAdmin, setShowNewAdmin] = useState(false);
  const [newAdminData, setNewAdminData] = useState({
    name: "",
    email: "",
    role: "admin" as const,
  });

  const stats: AdminStats = {
    totalAdmins: admins.length,
    totalUsers: 50000,
    activeUsers: 12450,
    systemHealth: 98,
  };

  const handleCreateAdmin = () => {
    if (!newAdminData.name.trim() || !newAdminData.email.trim()) return;

    const newAdmin: Admin = {
      id: Math.max(...admins.map((a) => a.id), 0) + 1,
      name: newAdminData.name,
      email: newAdminData.email,
      role: newAdminData.role,
      createdAt: new Date().toISOString().split("T")[0],
      lastActive: "Never",
      status: "active",
    };

    setAdmins([...admins, newAdmin]);
    setShowNewAdmin(false);
    setNewAdminData({ name: "", email: "", role: "admin" });
  };

  const handleDeleteAdmin = (id: number) => {
    if (id === 1) {
      alert("Cannot delete super admin");
      return;
    }
    setAdmins(admins.filter((a) => a.id !== id));
  };

  const handleUpdateRole = (id: number, newRole: "admin" | "super_admin") => {
    setAdmins(
      admins.map((a) => (a.id === id ? { ...a, role: newRole } : a))
    );
  };

  // Check if current user is super admin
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-800 mb-2">Admin Dashboard</h1>
          <p className="text-gray-600">Manage admins, monitor system health, and control project settings</p>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">Total Admins</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{stats.totalAdmins}</p>
              </div>
              <Shield className="w-8 h-8 text-blue-600" />
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">Total Users</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{stats.totalUsers.toLocaleString()}</p>
              </div>
              <Users className="w-8 h-8 text-green-600" />
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">Active Users</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{stats.activeUsers.toLocaleString()}</p>
              </div>
              <Users className="w-8 h-8 text-purple-600" />
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium">System Health</p>
                <p className="text-3xl font-bold text-gray-800 mt-2">{stats.systemHealth}%</p>
              </div>
              <Settings className="w-8 h-8 text-orange-600" />
            </div>
          </Card>
        </div>

        {/* Admin Management */}
        <Card className="p-6 mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Admin Management</h2>
            <Button
              onClick={() => setShowNewAdmin(true)}
              className="bg-blue-600 hover:bg-blue-700 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Create Admin
            </Button>
          </div>

          {showNewAdmin && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 mb-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-4">Create New Admin</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Name</label>
                  <Input
                    value={newAdminData.name}
                    onChange={(e) =>
                      setNewAdminData({ ...newAdminData, name: e.target.value })
                    }
                    placeholder="Admin name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                  <Input
                    value={newAdminData.email}
                    onChange={(e) =>
                      setNewAdminData({ ...newAdminData, email: e.target.value })
                    }
                    placeholder="admin@example.com"
                    type="email"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Role</label>
                  <select
                    value={newAdminData.role}
                    onChange={(e) =>
                      setNewAdminData({
                        ...newAdminData,
                        role: (e.target.value as any),
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleCreateAdmin}
                  className="bg-green-600 hover:bg-green-700"
                >
                  Create
                </Button>
                <Button
                  onClick={() => setShowNewAdmin(false)}
                  variant="outline"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {/* Admins Table */}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Name</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Email</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Role</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Status</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Created</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Last Active</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {admins.map((admin) => (
                  <tr key={admin.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 text-sm font-medium text-gray-800">{admin.name}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{admin.email}</td>
                    <td className="px-6 py-4 text-sm">
                      <select
                        value={admin.role}
                        onChange={(e) =>
                          handleUpdateRole(
                            admin.id,
                            e.target.value as "admin" | "super_admin"
                          )
                        }
                        className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        disabled={admin.id === 1}
                      >
                        <option value="admin">Admin</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <Badge
                        className={
                          admin.status === "active"
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-800"
                        }
                      >
                        {admin.status}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{admin.createdAt}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{admin.lastActive}</td>
                    <td className="px-6 py-4 text-sm">
                      <div className="flex gap-2">
                        <button className="p-2 hover:bg-blue-100 rounded-lg text-blue-600">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteAdmin(admin.id)}
                          disabled={admin.id === 1}
                          className="p-2 hover:bg-red-100 rounded-lg text-red-600 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* System Settings */}
        <Card className="p-6">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">System Settings</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Platform Name
              </label>
              <Input defaultValue="Codelearnify" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Support Email
              </label>
              <Input defaultValue="support@codelearnify.com" type="email" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Max Users
              </label>
              <Input defaultValue="100000" type="number" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Maintenance Mode
              </label>
              <select className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option>Disabled</option>
                <option>Enabled</option>
              </select>
            </div>
          </div>
          <Button className="mt-6 bg-blue-600 hover:bg-blue-700">Save Settings</Button>
        </Card>
      </div>
    </div>
  );
}
