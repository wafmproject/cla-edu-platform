import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line } from "recharts";
import { Plus, BarChart3, Users, TrendingUp, MessageSquare } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

const CATEGORIES = ["programming", "web-development", "data-science", "mathematics", "algorithms", "databases", "devops", "ai-ml", "other"] as const;
const DIFFICULTIES = ["beginner", "intermediate", "advanced"] as const;

export function AdminPanel() {
  const [activeTab, setActiveTab] = useState("courses");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [ticketFilter, setTicketFilter] = useState<"all" | "open" | "closed" | "escalated">("all");
  const [newCourse, setNewCourse] = useState({
    title: "",
    slug: "",
    category: "programming" as (typeof CATEGORIES)[number],
    difficulty: "beginner" as (typeof DIFFICULTIES)[number],
    isPremium: false,
  });

  const utils = trpc.useUtils();
  const statsQuery = trpc.admin.getStats.useQuery();
  const coursesQuery = trpc.admin.listCourses.useQuery();
  const trendsQuery = trpc.admin.getMonthlyTrends.useQuery();
  const ticketsQuery = trpc.admin.listTickets.useQuery({ status: ticketFilter });

  const createCourseMutation = trpc.admin.createCourse.useMutation({
    onSuccess: () => {
      utils.admin.listCourses.invalidate();
      utils.admin.getStats.invalidate();
      toast.success("Course created");
      setIsCreateDialogOpen(false);
      setNewCourse({ title: "", slug: "", category: "programming", difficulty: "beginner", isPremium: false });
    },
    onError: err => toast.error(err.message),
  });

  const updateCourseMutation = trpc.admin.updateCourse.useMutation({
    onSuccess: () => {
      utils.admin.listCourses.invalidate();
      toast.success("Course updated");
    },
    onError: err => toast.error(err.message),
  });

  const updateTicketMutation = trpc.admin.updateTicketStatus.useMutation({
    onSuccess: () => {
      utils.admin.listTickets.invalidate();
      toast.success("Ticket updated");
    },
    onError: err => toast.error(err.message),
  });

  const stats = statsQuery.data;
  const courses = coursesQuery.data ?? [];
  const tickets = ticketsQuery.data ?? [];

  const statCards = [
    { label: "Total Courses", value: stats?.totalCourses ?? "—", icon: BarChart3, color: "bg-blue-100 text-blue-600" },
    { label: "Total Users", value: stats?.totalUsers ?? "—", icon: Users, color: "bg-green-100 text-green-600" },
    { label: "Premium Users", value: stats?.premiumUsers ?? "—", icon: TrendingUp, color: "bg-purple-100 text-purple-600" },
    { label: "Open Tickets", value: tickets.filter(t => t.status === "open").length, icon: MessageSquare, color: "bg-orange-100 text-orange-600" },
  ];

  const handleCreateCourse = () => {
    if (!newCourse.title.trim() || !newCourse.slug.trim()) {
      toast.error("Title and slug are required");
      return;
    }
    createCourseMutation.mutate(newCourse);
  };

  if (statsQuery.error || coursesQuery.error) {
    const err = statsQuery.error ?? coursesQuery.error;
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-destructive">
          {err?.data?.code === "FORBIDDEN" ? "Super admin access required." : `Failed to load: ${err?.message}`}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 text-white py-12">
        <div className="max-w-7xl mx-auto px-6">
          <h1 className="text-4xl font-bold mb-2">Admin Dashboard</h1>
          <p className="text-blue-100">Manage courses, analytics, and student inquiries</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
          {statCards.map(stat => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label} className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-gray-600 text-sm mb-1">{stat.label}</p>
                    <p className="text-3xl font-bold text-gray-900">{stat.value}</p>
                  </div>
                  <div className={`${stat.color} p-3 rounded-lg`}>
                    <Icon className="w-6 h-6" />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 mb-8">
            <TabsTrigger value="courses">Courses</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
            <TabsTrigger value="inquiries">Student Inquiries</TabsTrigger>
          </TabsList>

          {/* Courses Tab — real data from admin.listCourses */}
          <TabsContent value="courses" className="space-y-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Your Courses</h2>
              <Button onClick={() => setIsCreateDialogOpen(true)} className="bg-blue-600 hover:bg-blue-700 gap-2">
                <Plus className="w-4 h-4" />
                Create Course
              </Button>
            </div>

            {coursesQuery.isLoading && <p className="text-sm text-muted-foreground">Loading courses...</p>}

            <div className="space-y-4">
              {courses.map(course => (
                <Card key={course.id} className="p-6 hover:shadow-lg transition-shadow">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-bold text-gray-900">{course.title}</h3>
                        <Badge variant={course.isPremium ? "default" : "outline"}>
                          {course.isPremium ? "premium" : "free"}
                        </Badge>
                      </div>
                      <p className="text-sm text-gray-600 mb-4">
                        {course.category.replace("-", " ")} · {course.difficulty}
                        {course.language ? ` · ${course.language}` : ""}
                      </p>

                      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                        <div>
                          <p className="text-xs text-gray-600">Enrollments</p>
                          <p className="text-lg font-semibold text-gray-900">{course.enrollmentCount?.toLocaleString() ?? 0}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600">Lessons</p>
                          <p className="text-lg font-semibold text-gray-900">{course.totalLessons ?? 0}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600">Est. hours</p>
                          <p className="text-lg font-semibold text-gray-900">{course.estimatedHours ?? "—"}</p>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs text-gray-600">Premium</span>
                      <Switch
                        checked={course.isPremium ?? false}
                        onCheckedChange={checked => updateCourseMutation.mutate({ courseId: course.id, isPremium: checked })}
                        disabled={updateCourseMutation.isPending}
                      />
                    </div>
                  </div>
                </Card>
              ))}
              {!coursesQuery.isLoading && courses.length === 0 && (
                <p className="text-sm text-muted-foreground">No courses yet — create one to get started.</p>
              )}
            </div>
          </TabsContent>

          {/* Analytics Tab — real month-by-month data from admin.getMonthlyTrends */}
          <TabsContent value="analytics" className="space-y-6">
            {trendsQuery.isLoading && <p className="text-sm text-muted-foreground">Loading analytics...</p>}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-4">New Users per Month</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={trendsQuery.data ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="newUsers" fill="#3b82f6" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>

              <Card className="p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-4">New Premium Subscriptions per Month</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={trendsQuery.data ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="newPremiumSubscriptions" stroke="#10b981" name="New subscriptions" />
                  </LineChart>
                </ResponsiveContainer>
              </Card>

              <Card className="p-6 lg:col-span-2">
                <h3 className="text-lg font-bold text-gray-900 mb-4">Lessons Completed per Month</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={trendsQuery.data ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="lessonsCompleted" fill="#8b5cf6" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </div>
            <p className="text-xs text-muted-foreground">
              Revenue isn't shown here yet — per-course/subscription payment tracking isn't wired up in the
              database yet (see MIGRATION.md).
            </p>
          </TabsContent>

          {/* Student Inquiries Tab — real tickets table */}
          <TabsContent value="inquiries" className="space-y-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Student Inquiries</h2>
              <Select value={ticketFilter} onValueChange={v => setTicketFilter(v as typeof ticketFilter)}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                  <SelectItem value="escalated">Escalated</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {ticketsQuery.isLoading && <p className="text-sm text-muted-foreground">Loading tickets...</p>}

            <div className="space-y-4">
              {tickets.map(ticket => (
                <Card key={ticket.id} className="p-6 hover:shadow-lg transition-shadow">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-bold text-gray-900">{ticket.subject}</h3>
                        <Badge variant={ticket.status === "open" ? "default" : ticket.status === "escalated" ? "destructive" : "outline"}>
                          {ticket.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-gray-600 mb-3">
                        From <span className="font-semibold">{ticket.userName}</span> ({ticket.userEmail})
                      </p>
                      <p className="text-gray-700 bg-gray-50 p-3 rounded">{ticket.description}</p>
                    </div>
                    <div className="text-right space-y-2">
                      <p className="text-xs text-gray-600">{new Date(ticket.createdAt).toLocaleDateString()}</p>
                      <div className="flex gap-2">
                        {ticket.status !== "closed" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateTicketMutation.mutate({ ticketId: ticket.id, status: "closed" })}
                          >
                            Close
                          </Button>
                        )}
                        {ticket.status !== "escalated" && ticket.status !== "closed" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateTicketMutation.mutate({ ticketId: ticket.id, status: "escalated" })}
                          >
                            Escalate
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
              {!ticketsQuery.isLoading && tickets.length === 0 && (
                <p className="text-sm text-muted-foreground">No tickets match this filter.</p>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Course</DialogTitle>
            <DialogDescription>
              Creates the course listing. Adding lessons/exercises to it happens separately.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Course Title</label>
              <Input
                placeholder="Enter course title"
                value={newCourse.title}
                onChange={e => setNewCourse({ ...newCourse, title: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Slug (URL-friendly identifier)</label>
              <Input
                placeholder="e.g. python-basics"
                value={newCourse.slug}
                onChange={e => setNewCourse({ ...newCourse, slug: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
              <Select value={newCourse.category} onValueChange={v => setNewCourse({ ...newCourse, category: v as typeof newCourse.category })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => (
                    <SelectItem key={c} value={c}>
                      {c.replace("-", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Difficulty</label>
              <Select value={newCourse.difficulty} onValueChange={v => setNewCourse({ ...newCourse, difficulty: v as typeof newCourse.difficulty })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIFFICULTIES.map(d => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Switch checked={newCourse.isPremium} onCheckedChange={checked => setNewCourse({ ...newCourse, isPremium: checked })} />
              <span className="text-sm text-gray-700">Premium course</span>
            </div>

            <div className="flex gap-3 pt-4">
              <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)} className="flex-1">
                Cancel
              </Button>
              <Button onClick={handleCreateCourse} disabled={createCourseMutation.isPending} className="flex-1 bg-blue-600 hover:bg-blue-700">
                {createCourseMutation.isPending ? "Creating..." : "Create Course"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
