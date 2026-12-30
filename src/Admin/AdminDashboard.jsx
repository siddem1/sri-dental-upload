import Scheduling from "./Scheduling.jsx";
import { useState } from "react";
import { Link } from "react-router-dom";
import Reports from "./components/Reports.jsx";
import {
  LayoutDashboard,
  CalendarDays,
  CalendarClock,
  CalendarCheck,
  Users,
  Stethoscope,
  MessageCircle,
  Star,
  ChartColumn,
  Settings,
  HeartPulse,
  Clock,
  CheckCircle,
  Search,
  Menu,
  X,
  ExternalLink,
  UserRound
} from "lucide-react";

import "./AdminDashboard.css";

const initialAppointments = [
  {
    id: "SD-DEMO001",
    name: "Demo Patient 01",
    service: "General Dentistry",
    date: "2026-12-27",
    time: "Morning",
    status: "Pending Admin Review"
  },
  {
    id: "SD-DEMO002",
    name: "Demo Patient 02",
    service: "Teeth Cleaning",
    date: "2026-12-27",
    time: "10:00 AM",
    ConfirmedDate: "2026-12-27",
    ConfirmedTime: "10:00",
    dentist:"Demo Dentist 1",
    room:"Room 1",
    status: "Confirmed"
  },
  {
    id: "SD-DEMO003",
    name: "Demo Patient 03",
    service: "Orthodontics",
    date: "2026-12-21",
    time: "09:30 AM",
    status: "Completed"
  },
  {
    id: "SD-DEMO004",
    name: "Demo Patient 04",
    service: "Cosmetic Dentistry",
    date: "2026-12-28",
    time: "Afternoon",
    status: "Pending Admin Review"
  }
];

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Appointments", icon: CalendarDays },
  { name: "Scheduling", icon: CalendarClock },
  { name: "Patients", icon: Users },
  { name: "Dentists", icon: Stethoscope },
  { name: "WhatsApp Logs", icon: MessageCircle },
  { name: "Feedback", icon: Star },
  { name: "Reports", icon: ChartColumn },
  { name: "Settings", icon: Settings }
];

function AdminDashboard() {
  const [appointments, setAppointments] =
    useState(initialAppointments);

  const [activePage, setActivePage] =
    useState("Dashboard");

  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [selectedId, setSelectedId] = useState(null);

  const selected = appointments.find(
    (appointment) => appointment.id === selectedId
  );

  const statuses = [
    "Pending Admin Review",
    "Awaiting Customer Confirmation",
    "Confirmed",
    "Reschedule Requested",
    "Checked In",
    "Completed",
    "Cancelled",
    "No-show"
  ];

  const stats = [
    {
      title: "Total Appointments",
      value: appointments.length,
      icon: CalendarDays,
      color: "teal"
    },
    {
      title: "Pending Review",
      value: appointments.filter(
        (a) => a.status === "Pending Admin Review"
      ).length,
      icon: Clock,
      color: "orange"
    },
    {
      title: "Confirmed",
      value: appointments.filter(
        (a) => a.status === "Confirmed"
      ).length,
      icon: CalendarCheck,
      color: "blue"
    },
    {
      title: "Completed",
      value: appointments.filter(
        (a) => a.status === "Completed"
      ).length,
      icon: CheckCircle,
      color: "green"
    }
  ];

  const filteredAppointments = appointments.filter(
    (appointment) => {
      const text = [
        appointment.name,
        appointment.id,
        appointment.service
      ].join(" ").toLowerCase();

      return (
        text.includes(search.toLowerCase()) &&
        (filter === "All" ||
          appointment.status === filter)
      );
    }
  );

  const allowedActions = {
    "Pending Admin Review": ["Cancelled"],
    "Awaiting Customer Confirmation": ["Cancelled"],
    "Confirmed": [
      "Checked In",
      "Cancelled",
      "No-show"
    ],
    "Checked In": ["Completed"],
    "Reschedule Requested": ["Cancelled"]
  };

  function updateStatus(id, status) {
    setAppointments((previous) =>
      previous.map((appointment) => {
        if (appointment.id !== id) {
          return appointment;
        }

        const allowed =
          allowedActions[appointment.status] || [];

        return allowed.includes(status)
          ? { ...appointment, status }
          : appointment;
      })
    );
  }

  return (
    <div className="sd-admin">

      {sidebarOpen && (
        <button
          className="sd-overlay"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={
          `sd-sidebar ${sidebarOpen ? "sd-open" : ""}`
        }
      >
        <div className="sd-brand">
          <HeartPulse size={30} />

          <div>
            <h2>Sri Dental</h2>
            <span>Admin Panel</span>
          </div>
        </div>

        <nav className="sd-menu">
          {menuItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={
                  activePage === item.name
                    ? "sd-active"
                    : ""
                }
                onClick={() => {
                  setActivePage(item.name);
                  setSidebarOpen(false);
                }}
              >
                <Icon size={20} />
                {item.name}
              </button>
            );
          })}
        </nav>

        <Link to="/" className="sd-website-link">
          <ExternalLink size={18} />
          Visit Website
        </Link>
      </aside>

      <div className="sd-main">

        <header className="sd-topbar">
          <button
            className="sd-menu-toggle"
            aria-label="Toggle navigation"
            aria-expanded={sidebarOpen}
            onClick={() =>
              setSidebarOpen(!sidebarOpen)
            }
          >
            {sidebarOpen ? <X /> : <Menu />}
          </button>

          <div>
            <h3>Admin Workspace</h3>
            <span>Frontend demonstration</span>
          </div>

          <div className="sd-user">
            <UserRound size={22} />

            <div>
              <strong>Clinic Admin</strong>
              <span>Demo Account</span>
            </div>
          </div>
        </header>

        <main className="sd-content">

          <div className="sd-page-heading">
            <h1>{activePage}</h1>
            <p>
              Manage Sri Dental appointment operations.
            </p>
          </div>

          <div className="sd-demo-notice">
            Demo admin panel. No live patient data,
            authentication or WhatsApp messages.
          </div>

          {activePage === "Dashboard" && (
            <div className="sd-stats">
              {stats.map((stat) => {
                const Icon = stat.icon;

                return (
                  <article
                    className="sd-stat-card"
                    key={stat.title}
                  >
                    <div
                      className={
                        `sd-stat-icon ${stat.color}`
                      }
                    >
                      <Icon size={24} />
                    </div>

                    <p>{stat.title}</p>
                    <h2>{stat.value}</h2>
                  </article>
                );
              })}
            </div>
          )}

          {(
            activePage === "Dashboard" ||
            activePage === "Appointments"
          ) ? (
            <section className="sd-panel">

              <div className="sd-panel-heading">
                <h2>
                  {activePage === "Dashboard"
                    ? "Recent Appointments"
                    : "All Appointments"}
                </h2>

                {activePage === "Dashboard" && (
                  <button
                    className="sd-action"
                    onClick={() =>
                      setActivePage("Appointments")
                    }
                  >
                    View All
                  </button>
                )}
              </div>

              <div className="sd-filters">

                <div className="sd-search">
                  <Search size={18} />

                  <input
                    aria-label="Search appointments"
                    placeholder="Search appointments..."
                    value={search}
                    onChange={(e) =>
                      setSearch(e.target.value)
                    }
                  />
                </div>

                <select
                  aria-label="Filter by status"
                  value={filter}
                  onChange={(e) =>
                    setFilter(e.target.value)
                  }
                >
                  <option value="All">
                    All Statuses
                  </option>

                  {statuses.map((status) => (
                    <option key={status}>
                      {status}
                    </option>
                  ))}
                </select>

              </div>

              <div className="sd-table-wrapper">
                <table className="sd-table">
                  <thead>
                    <tr>
                      <th>Reference ID</th>
                      <th>Patient</th>
                      <th>Service</th>
                      <th>Date & Time</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredAppointments.map((a) => (
                      <tr key={a.id}>
                        <td>{a.id}</td>
                        <td>{a.name}</td>
                        <td>{a.service}</td>

                        <td>
                         {a.confirmedDate || a.date}
                         <small>{a.confirmedTime || a.time}</small>
                        </td>

                        <td>
                          <span
                            className={
                              "sd-status " +
                              a.status.toLowerCase()
                                .replaceAll(" ", "-")
                            }
                          >
                            {a.status}
                          </span>
                        </td>

                        <td>
                          <button
                            className="sd-action"
                            onClick={() =>
                              setSelectedId(a.id)
                            }
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}

                    {filteredAppointments.length === 0 && (
                      <tr>
                        <td colSpan={6}>
                          No matching appointments.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ) : activePage === "Scheduling" ? (
  <Scheduling
    appointments={appointments}
    setAppointments={setAppointments}
  />
     ) : (
            <section className="sd-panel">
              <h2>{activePage}</h2>

              <p>
                This module will be implemented
                in the next development stages.
              </p>

              <button
                className="sd-action"
                onClick={() =>
                  setActivePage("Dashboard")
                }
              >
                Back to Dashboard
              </button>
            </section>
          )}

          {selected && (
            <section className="sd-panel sd-details">

              <div className="sd-panel-heading">
                <h2>Appointment Details</h2>

                <button
                  className="sd-close"
                  aria-label="Close appointment details"
                  onClick={() => setSelectedId(null)}
                >
                  <X size={22} />
                </button>
              </div>

              <p><strong>ID:</strong> {selected.id}</p>
              <p><strong>Patient:</strong> {selected.name}</p>
              <p><strong>Service:</strong> {selected.service}</p>
              <p><strong>Date:</strong> {selected.date}</p>
              <p><strong>Time:</strong> {selected.time}</p>
              <p><strong>Status:</strong> {selected.status}</p>

              {selected.status ===
                "Pending Admin Review" && (
                <p className="sd-demo-notice">
                  Confirmation requires dentist
                  availability and slot assignment.
                  We will add this in Scheduling.
                </p>
              )}

              <div className="sd-detail-actions">
                {(
                  allowedActions[selected.status] || []
                ).map((status) => (
                  <button
                    key={status}
                    className="sd-action"
                    onClick={() =>
                      updateStatus(selected.id, status)
                    }
                  >
                    Mark {status}
                  </button>
                ))}
              </div>

            </section>
          )}

        </main>
      </div>
    </div>
  );
}

export default AdminDashboard;
