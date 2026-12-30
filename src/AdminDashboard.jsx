import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "./api.js";
import AccountManagement from "./AccountManagement.jsx";
import AppointmentDetailsModal from "./AppointmentDetailsModal.jsx";
import ClinicSettings from "./ClinicSettings.jsx";
import DentistManagement from "./DentistManagement.jsx";
import Patients from "./Patients.jsx";
import Scheduling from "./Scheduling.jsx";
import PersistentWhatsAppLogs from "./components/PersistentWhatsAppLogs.jsx";
import FeedbackManagement from "./FeedbackManagement.jsx";
import Reports from "./components/Reports.jsx";
import {
  LayoutDashboard,
  CalendarDays,
  CalendarClock,
  Users,
  Stethoscope,
  MessageCircle,
  Star,
  ChartColumn,
  Settings,
  Sparkles,
  Clock,
  CheckCircle,
  Search,
  Menu,
  X,
  ExternalLink,
  UserRound,
  ChevronDown,
  LogOut,
  UserCog,
  CalendarCheck,
  UserCheck,
  UserMinus,
  Ban,
} from "lucide-react";
import "./AdminDashboard.css";

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Appointments", icon: CalendarDays },
  { name: "Scheduling", icon: CalendarClock },
  { name: "Patients", icon: Users },
  { name: "Dentists", icon: Stethoscope },
  { name: "Account Management", icon: UserCog },
  { name: "WhatsApp Logs", icon: MessageCircle },
  { name: "Feedback", icon: Star },
  { name: "Reports", icon: ChartColumn },
  { name: "Settings", icon: Settings },
];

const statuses = [
  "Pending Admin Review",
  "Awaiting Customer Confirmation",
  "Confirmed",
  "Reschedule Requested",
  "Checked In",
  "Completed",
  "Cancelled",
  "No-show",
];

function AdminDashboard({ admin, onLogout }) {
  const [appointments, setAppointments] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [activePage, setActivePage] = useState("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [sort, setSort] = useState("newest");
  const [selectedId, setSelectedId] = useState(null);

  const loadAppointments = useCallback(async () => {
    setLoadError("");
    try {
      const data = await apiRequest("/appointments");
      setAppointments(data.appointments);
      setStats(data.stats);
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWhatsAppLogs = useCallback(async ({ search: logSearch = "", status = "All", page = 1, pageSize = 25 } = {}) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), status });
    if (logSearch) params.set("search", logSearch);
    return apiRequest(`/whatsapp/logs?${params}`);
  }, []);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const filteredAppointments = useMemo(() => {
    const matching = appointments.filter((appointment) => {
      const text = [
        appointment.patientName,
        appointment.referenceId,
        appointment.phone,
        appointment.treatment,
      ].join(" ").toLowerCase();
      return text.includes(search.toLowerCase()) &&
        (filter === "All" || appointment.status === filter);
    });

    return matching.sort((left, right) => {
      if (sort === "oldest") return new Date(left.createdAt) - new Date(right.createdAt);
      if (sort === "appointment") {
        return new Date(left.confirmedStartAt || left.requestedStartAt || 0) -
          new Date(right.confirmedStartAt || right.requestedStartAt || 0);
      }
      return new Date(right.createdAt) - new Date(left.createdAt);
    });
  }, [appointments, filter, search, sort]);

  const statCards = [
    { title: "New Requests", key: "newRequests", icon: CalendarDays, color: "teal" },
    { title: "Pending Admin Review", key: "Pending Admin Review", icon: Clock, color: "orange" },
    { title: "Awaiting Customer", key: "Awaiting Customer Confirmation", icon: CalendarClock, color: "orange" },
    { title: "Today's Appointments", key: "today", icon: CalendarCheck, color: "blue" },
    { title: "Confirmed", key: "Confirmed", icon: CalendarCheck, color: "blue" },
    { title: "Checked In", key: "Checked In", icon: UserCheck, color: "teal" },
    { title: "Completed", key: "Completed", icon: CheckCircle, color: "green" },
    { title: "Cancelled", key: "Cancelled", icon: Ban, color: "orange" },
    { title: "No-show", key: "No-show", icon: UserMinus, color: "orange" },
  ];

  function navigateTo(page) {
    setActivePage(page);
    setSidebarOpen(false);
  }

  return (
    <div className="sd-admin admin-layout">
      {sidebarOpen && (
        <button type="button" className="sd-overlay" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        id="admin-navigation"
        aria-label="Primary navigation"
        className={`sd-sidebar admin-sidebar ${sidebarOpen ? "sd-open" : ""}`}
      >
        <div className="sd-brand">
          <Sparkles size={30} />
          <div><h2>Sri Dental</h2><span>Admin Panel</span></div>
        </div>

        <nav className="sd-menu">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.name}
                className={activePage === item.name ? "sd-active" : ""}
                onClick={() => navigateTo(item.name)}
              >
                <Icon size={20} />{item.name}
              </button>
            );
          })}
        </nav>

        <a
          href="http://localhost:5173/"
          className="sd-website-link"
          target="_blank"
          rel="noreferrer"
        ><ExternalLink size={18} />Visit Website</a>
        <button type="button" className="sd-sidebar-logout" onClick={onLogout}>
          <LogOut size={18} />Logout
        </button>
      </aside>

      <div className="sd-main admin-main">
        <header className={`sd-topbar admin-header ${sidebarOpen ? "sd-navigation-open" : ""}`}>
          <button
            type="button"
            className="sd-menu-toggle"
            aria-label="Toggle navigation"
            aria-controls="admin-navigation"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >{sidebarOpen ? <X /> : <Menu />}</button>
          <div><h3>Admin Workspace</h3><span>Secure clinic administration</span></div>

          <div className="sd-profile">
            <button
              className="sd-user"
              type="button"
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              onClick={() => setProfileOpen((open) => !open)}
            >
              <UserRound size={22} />
              <span className="sd-user-copy">
                <strong>{admin.name}</strong>
                <span>{admin.role === "super_admin" ? "Super Admin" : "Admin"}</span>
              </span>
              <ChevronDown size={16} className="sd-profile-chevron" />
            </button>
            {profileOpen && (
              <div className="sd-profile-menu" role="menu">
                <strong>{admin.name}</strong>
                <span>{admin.email}</span>
                <span className="sd-profile-role">{admin.role === "super_admin" ? "Super Admin" : "Admin"}</span>
                <button type="button" role="menuitem" onClick={onLogout}><LogOut size={16} />Logout</button>
              </div>
            )}
          </div>
        </header>

        <main className="sd-content admin-content">
          <div className="sd-page-heading">
            <h1>{activePage}</h1>
            <p>Manage Sri Dental appointment operations.</p>
          </div>

          <div className="sd-demo-notice">Connected to the Sri Dental backend and MongoDB database.</div>
          {loading && <div className="sd-demo-notice" role="status">Loading appointment records...</div>}
          {loadError && <div className="sd-load-error" role="alert">{loadError}</div>}

          {activePage === "Dashboard" && (
            <div className="sd-stats admin-stats">
              {statCards.map((stat) => {
                const Icon = stat.icon;
                return (
                  <article className="sd-stat-card admin-stat-card" key={stat.title}>
                    <div className={`sd-stat-icon ${stat.color}`}><Icon size={23} /></div>
                    <p>{stat.title}</p>
                    <h2>{stats[stat.key] || 0}</h2>
                  </article>
                );
              })}
            </div>
          )}

          {(activePage === "Dashboard" || activePage === "Appointments") && (
            <section className="sd-panel admin-panel">
              <div className="sd-panel-heading">
                <h2>{activePage === "Dashboard" ? "Recent Appointments" : "Appointment History"}</h2>
                {activePage === "Dashboard" && (
                  <button className="sd-action" onClick={() => navigateTo("Appointments")}>View All</button>
                )}
              </div>
              <div className="sd-filters">
                <div className="sd-search">
                  <Search size={18} />
                  <input aria-label="Search appointments" placeholder="Search reference, name or phone..." value={search} onChange={(event) => setSearch(event.target.value)} />
                </div>
                <select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)}>
                  <option value="All">All statuses</option>
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
                <select aria-label="Sort appointments" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="newest">Newest requests</option>
                  <option value="oldest">Oldest requests</option>
                  <option value="appointment">Appointment time</option>
                </select>
              </div>

              <div className="sd-table-wrapper admin-table-wrapper">
                <table className="sd-table admin-table">
                  <thead><tr><th>Reference ID</th><th>Patient</th><th>Service</th><th>Requested / confirmed</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {filteredAppointments.slice(0, activePage === "Dashboard" ? 8 : 500).map((appointment) => (
                      <tr key={appointment._id}>
                        <td>{appointment.referenceId || "Legacy record"}</td>
                        <td>{appointment.patientName}<small>{appointment.phone}</small></td>
                        <td>{appointment.treatment}</td>
                        <td>
                          {appointment.confirmedDate || appointment.requestedDate || appointment.appointmentDate}
                          <small>{appointment.confirmedTime || appointment.requestedTime || appointment.appointmentTime}</small>
                        </td>
                        <td><span className={`sd-status status-badge ${appointment.status.toLowerCase().replaceAll(" ", "-")}`}>{appointment.status}</span></td>
                        <td><button className="sd-action admin-btn" onClick={() => setSelectedId(appointment._id)}>View</button></td>
                      </tr>
                    ))}
                    {!filteredAppointments.length && (
                      <tr><td colSpan={6}>No matching appointments.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activePage === "Account Management" && <AccountManagement admin={admin} />}
          {activePage === "Scheduling" && (
            <Scheduling
              appointments={appointments}
              onRefresh={loadAppointments}
              onSelectAppointment={setSelectedId}
            />
          )}
          {activePage === "Dentists" && <DentistManagement />}
          {activePage === "Patients" && (
            <Patients onAppointmentsChanged={loadAppointments} />
          )}
          {activePage === "Settings" && <ClinicSettings />}
          {activePage === "WhatsApp Logs" && (
            <PersistentWhatsAppLogs loadLogs={loadWhatsAppLogs} admin={admin} />
          )}
          {activePage === "Feedback" && <FeedbackManagement />}
          {activePage === "Reports" && <Reports />}
          {!["Dashboard", "Appointments", "Scheduling", "Patients", "Dentists", "Settings", "Account Management", "WhatsApp Logs", "Feedback" , "Reports"].includes(activePage) && (
            <section className="sd-panel admin-panel">
              <h2>{activePage}</h2>
              <p>This module is not part of the current appointment workflow implementation.</p>
              <button className="sd-action" onClick={() => navigateTo("Dashboard")}>Back to Dashboard</button>
            </section>
          )}
        </main>
      </div>

      {selectedId && (
        <AppointmentDetailsModal
          appointmentId={selectedId}
          currentAppointment={appointments.find((appointment) => appointment._id === selectedId)}
          onClose={() => setSelectedId(null)}
          onUpdated={loadAppointments}
          onOpenScheduling={() => navigateTo("Scheduling")}
        />
      )}
    </div>
  );
}

export default AdminDashboard;
