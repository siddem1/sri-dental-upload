import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";
import "./Reports.css";

const EMPTY_REPORTS = {
  appointments: {
    total: 0,
    statusCounts: {},
    monthly: [],
    treatments: [],
  },
  patients: {
    totalActive: 0,
    newPatients: 0,
    whatsappConsent: 0,
    periodWhatsappConsent: 0,
    pendingIdentityReviews: 0,
    monthly: [],
  },
  feedback: {
    total: 0,
    averageRating: 0,
    fiveStarCount: 0,
    fiveStarPercentage: 0,
    ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  },
  whatsapp: {
    SIMULATED: 0,
    MOCK_FAILED: 0,
    LOG_ERROR: 0,
    RETRYING: 0,
    totalRetries: 0,
  },
};

const FILTER_OPTIONS = [
  { value: "all-time", label: "All time" },
  { value: "today", label: "Today" },
  { value: "last-7-days", label: "Last 7 Days" },
  { value: "last-30-days", label: "Last 30 Days" },
  { value: "this-month", label: "This Month" },
  { value: "custom", label: "Custom Date Range" },
];

const STATUS_COLORS = {
  Completed: "#168568",
  Cancelled: "#d45d5d",
  Confirmed: "#3d78c5",
  Pending: "#d39a34",
  "Checked In": "#21a5a0",
  "No-show": "#8f6ac6",
};

const WHATSAPP_STATUSES = [
  { key: "SIMULATED", label: "Mock simulation successful", color: "#168568" },
  { key: "MOCK_FAILED", label: "Mock notification failed", color: "#d45d5d" },
  { key: "LOG_ERROR", label: "Logging error", color: "#d39a34" },
  { key: "RETRYING", label: "Retrying", color: "#3d78c5" },
];

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getPresetRange(value) {
  const today = new Date();
  const to = localDateString(today);
  const fromDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (value === "today") return { from: to, to };
  if (value === "last-7-days") fromDate.setDate(fromDate.getDate() - 6);
  if (value === "last-30-days") fromDate.setDate(fromDate.getDate() - 29);
  if (value === "this-month") fromDate.setDate(1);

  return { from: localDateString(fromDate), to };
}

function csvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function downloadCSV(reports, dateRange) {
  const rangeLabel = dateRange.from || dateRange.to
    ? `${dateRange.from || "Beginning"} to ${dateRange.to || "Today"}`
    : "All time";
  const rows = [
    ["Sri Dental - Reports & Analytics"],
    ["Selected date range", rangeLabel],
    ["Report generated", new Date().toISOString()],
    [],
    ["Appointments"],
    ["Total in selected range", reports.appointments.total],
    ["Month", "Appointments"],
    ...reports.appointments.monthly.map(({ month, count }) => [month, count]),
    [],
    ["Appointment status", "Count"],
    ...Object.entries(reports.appointments.statusCounts),
    [],
    ["Popular treatment", "Appointments"],
    ...reports.appointments.treatments.map(({ treatment, count }) => [
      treatment,
      count,
    ]),
    [],
    ["Patients"],
    ["All-time registered patients", reports.patients.totalActive],
    ["New patients in selected range", reports.patients.newPatients],
    ["WhatsApp consent (all-time)", reports.patients.whatsappConsent],
    [
      "WhatsApp consent among new patients in selected range",
      reports.patients.periodWhatsappConsent,
    ],
    ["Pending identity reviews (all-time)", reports.patients.pendingIdentityReviews],
    [],
    ["Feedback"],
    ["Submissions in selected range", reports.feedback.total],
    ["Average rating", reports.feedback.averageRating],
    ["Five-star submissions", reports.feedback.fiveStarCount],
    ["Five-star feedback percentage", `${reports.feedback.fiveStarPercentage}%`],
    ["Rating", "Submissions"],
    ...Object.entries(reports.feedback.ratingDistribution).map(
      ([rating, count]) => [`${rating} star`, count]
    ),
    [],
    ["WhatsApp notifications (mock logging only)", "Count"],
    ["Successful mock simulations (not actual deliveries)", reports.whatsapp.SIMULATED],
    ["Failed notifications", reports.whatsapp.MOCK_FAILED],
    ["Logging errors", reports.whatsapp.LOG_ERROR],
    ["Retrying notifications", reports.whatsapp.RETRYING],
    ["Retry attempts", reports.whatsapp.totalRetries],
  ];

  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "sri-dental-reports.csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function StatCard({ title, value, description, tone = "" }) {
  return (
    <article className={`report-stat-card ${tone}`}>
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{description}</small>
    </article>
  );
}

function ChartPanel({ title, description, children, className = "" }) {
  return (
    <section className={`reports-panel ${className}`}>
      <div className="reports-panel-heading">
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function MonthlyTrend({ data, label }) {
  if (!data.length) return <p className="reports-empty">No data for this period.</p>;

  const width = 720;
  const height = 250;
  const padding = { top: 20, right: 20, bottom: 42, left: 42 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const max = Math.max(1, ...data.map((item) => item.count));
  const points = data.map((item, index) => ({
    ...item,
    x: padding.left + (index * plotWidth) / Math.max(data.length - 1, 1),
    y: padding.top + plotHeight - (item.count / max) * plotHeight,
  }));
  const path = points.map((point, index) =>
    `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
  ).join(" ");
  const labelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <div className="reports-chart-wrap">
      <svg
        className="reports-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${label} grouped by month`}
      >
        {[0, 0.5, 1].map((fraction) => {
          const y = padding.top + plotHeight * fraction;
          const value = Math.round(max * (1 - fraction));
          return (
            <g key={fraction}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
              <text x={padding.left - 10} y={y + 4} textAnchor="end">{value}</text>
            </g>
          );
        })}
        <path className="reports-trend-area" d={`${path} L ${points[points.length - 1].x} ${padding.top + plotHeight} L ${points[0].x} ${padding.top + plotHeight} Z`} />
        <path className="reports-trend-line" d={path} />
        {points.map((point, index) => {
          const showLabel = index % labelStep === 0 || index === points.length - 1;
          const monthLabel = new Date(`${point.month}-01T00:00:00.000Z`)
            .toLocaleDateString("en", { month: "short", year: "2-digit", timeZone: "UTC" });
          return (
            <g key={point.month}>
              <circle cx={point.x} cy={point.y} r="4">
                <title>{`${monthLabel}: ${point.count} ${label.toLowerCase()}`}</title>
              </circle>
              {showLabel && (
                <text x={point.x} y={height - 13} textAnchor="middle">{monthLabel}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function BarList({ items, colors = {}, emptyMessage = "No data for this period." }) {
  if (!items.length || items.every((item) => item.count === 0)) {
    return <p className="reports-empty">{emptyMessage}</p>;
  }
  const max = Math.max(1, ...items.map((item) => item.count));

  return (
    <div className="reports-bar-list">
      {items.map((item) => (
        <div className="reports-bar-item" key={item.label}>
          <div className="reports-bar-label">
            <span>{item.label}</span>
            <strong>{item.count}</strong>
          </div>
          <div
            className="reports-bar-track"
            role="img"
            aria-label={`${item.label}: ${item.count}`}
            title={`${item.label}: ${item.count}`}
          >
            <div
              className="reports-bar-fill"
              style={{
                width: `${(item.count / max) * 100}%`,
                backgroundColor: colors[item.label] || undefined,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function getAppointmentStatusGroups(statusCounts) {
  const pendingStatuses = [
    "Pending",
    "Pending Admin Review",
    "Awaiting Customer Confirmation",
    "Reschedule Requested",
  ];
  const countStatuses = (statuses) => statuses.reduce(
    (total, status) => total + (statusCounts[status] || 0),
    0
  );

  return [
    { label: "Completed", count: countStatuses(["Completed"]) },
    { label: "Cancelled", count: countStatuses(["Cancelled"]) },
    { label: "Confirmed", count: countStatuses(["Confirmed"]) },
    { label: "Pending", count: countStatuses(pendingStatuses) },
    { label: "Checked In", count: countStatuses(["Checked In"]) },
    { label: "No-show", count: countStatuses(["No-show"]) },
  ];
}

function Reports() {
  const [reports, setReports] = useState(EMPTY_REPORTS);
  const [filterType, setFilterType] = useState("all-time");
  const [draftRange, setDraftRange] = useState({ from: "", to: "" });
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterError, setFilterError] = useState("");

  const loadReports = useCallback(async (signal) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams();
      if (appliedRange.from) params.set("from", appliedRange.from);
      if (appliedRange.to) params.set("to", appliedRange.to);
      const query = params.toString();
      const response = await apiRequest(
        `/reports/overview${query ? `?${query}` : ""}`,
        { signal }
      );
      setReports({
        ...EMPTY_REPORTS,
        ...response.reports,
        appointments: { ...EMPTY_REPORTS.appointments, ...response.reports.appointments },
        patients: { ...EMPTY_REPORTS.patients, ...response.reports.patients },
        feedback: { ...EMPTY_REPORTS.feedback, ...response.reports.feedback },
        whatsapp: { ...EMPTY_REPORTS.whatsapp, ...response.reports.whatsapp },
      });
    } catch (err) {
      if (!signal.aborted) setError(err.message || "Unable to load reports.");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [appliedRange]);

  useEffect(() => {
    const controller = new AbortController();
    loadReports(controller.signal);
    return () => controller.abort();
  }, [loadReports]);

  const applyPreset = (value) => {
    setFilterError("");
    setFilterType(value);
    if (value === "all-time") {
      setDraftRange({ from: "", to: "" });
      setAppliedRange({ from: "", to: "" });
    } else if (value !== "custom") {
      const range = getPresetRange(value);
      setDraftRange(range);
      setAppliedRange(range);
    }
  };

  const applyCustomRange = () => {
    if (!draftRange.from && !draftRange.to) {
      setFilterError("Choose at least one date for the custom range.");
      return;
    }
    if (draftRange.from && draftRange.to && draftRange.from > draftRange.to) {
      setFilterError("The end date must be on or after the start date.");
      return;
    }
    setFilterError("");
    setAppliedRange(draftRange);
  };

  const statusCounts = reports.appointments.statusCounts || {};
  const appointmentStatuses = getAppointmentStatusGroups(statusCounts);
  const treatmentItems = reports.appointments.treatments.map((item) => ({
    label: item.treatment || "Unspecified",
    count: item.count,
  }));
  const ratingItems = Object.entries(reports.feedback.ratingDistribution)
    .map(([rating, count]) => ({ label: `${rating} ${Number(rating) === 1 ? "star" : "stars"}`, count }));
  const ratingColors = Object.fromEntries(
    ratingItems.map((item, index) => [item.label, ["#bec9d7", "#90a8be", "#6a9da9", "#3f978b", "#168568"][index]])
  );
  const whatsappItems = WHATSAPP_STATUSES.map((status) => ({
    label: status.label,
    count: reports.whatsapp[status.key] || 0,
  }));
  const whatsappColors = Object.fromEntries(
    WHATSAPP_STATUSES.map((status) => [status.label, status.color])
  );
  const customRange = filterType === "custom";
  const rangeDescription = appliedRange.from || appliedRange.to
    ? `${appliedRange.from || "Beginning"} – ${appliedRange.to || "Today"}`
    : "All-time data";

  return (
    <section className="reports-page">
      <header className="reports-header">
        <div>
          <p className="reports-eyebrow">CLINIC INSIGHTS</p>
          <h2>Reports &amp; Analytics</h2>
          <p>Understand clinic performance and patient activity at a glance.</p>
        </div>
        <button
          type="button"
          className="reports-export-button"
          onClick={() => downloadCSV(reports, appliedRange)}
          disabled={loading || Boolean(error)}
        >
          Export CSV
        </button>
      </header>

      <section className="reports-filters" aria-label="Report date filters">
        <label className="reports-filter-select">
          Date range
          <select value={filterType} onChange={(event) => applyPreset(event.target.value)}>
            {FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        {customRange && (
          <>
            <label>
              From
              <input
                type="date"
                value={draftRange.from}
                max={draftRange.to || undefined}
                onChange={(event) => setDraftRange((range) => ({ ...range, from: event.target.value }))}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={draftRange.to}
                min={draftRange.from || undefined}
                onChange={(event) => setDraftRange((range) => ({ ...range, to: event.target.value }))}
              />
            </label>
            <button type="button" onClick={applyCustomRange} disabled={loading}>
              Apply range
            </button>
          </>
        )}
        {!customRange && (
          <span className="reports-range-caption" aria-live="polite">
            Showing {rangeDescription}
          </span>
        )}
        <button
          type="button"
          className="reports-reset-button"
          onClick={() => applyPreset("all-time")}
          disabled={loading || filterType === "all-time"}
        >
          Reset
        </button>
      </section>

      {filterError && <p className="reports-filter-error" role="alert">{filterError}</p>}
      {error && (
        <div className="reports-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => loadReports(new AbortController().signal)}>
            Try again
          </button>
        </div>
      )}
      {loading && (
        <div className="reports-message" role="status">
          <span className="reports-spinner" aria-hidden="true" />
          Loading clinic reports…
        </div>
      )}

      {!loading && !error && (
        <>
          <section aria-labelledby="reports-overview-title">
            <div className="reports-section-heading">
              <div>
                <h3 id="reports-overview-title">Clinic overview</h3>
                <p>Activity and feedback for {rangeDescription.toLowerCase()}.</p>
              </div>
            </div>
            <div className="reports-stat-grid">
              <StatCard title="Appointments" value={reports.appointments.total} description="Created in selected range" tone="teal" />
              <StatCard title="Registered patients" value={reports.patients.totalActive} description="All-time active patient records" tone="blue" />
              <StatCard title="New patients" value={reports.patients.newPatients} description="Registered in selected range" tone="green" />
              <StatCard title="Average rating" value={`${reports.feedback.averageRating} / 5`} description={`${reports.feedback.total} feedback submissions`} tone="gold" />
            </div>
          </section>

          <div className="reports-content-grid">
            <ChartPanel title="Appointment trends" description="New appointment requests grouped by month">
              <MonthlyTrend data={reports.appointments.monthly} label="Appointments" />
            </ChartPanel>
            <ChartPanel title="Appointment status" description="Appointments created in the selected range">
              {reports.appointments.total ? (
                <div className="reports-status-summary">
                  {appointmentStatuses.slice(0, 4).map((item) => (
                    <div className="reports-status-chip" key={item.label}>
                      <i style={{ backgroundColor: STATUS_COLORS[item.label] }} />
                      <span>{item.label}</span>
                      <strong>{item.count}</strong>
                    </div>
                  ))}
                </div>
              ) : null}
              <BarList items={appointmentStatuses} colors={STATUS_COLORS} />
            </ChartPanel>
          </div>

          <div className="reports-content-grid">
            <ChartPanel title="Popular treatments" description="Most requested treatments in this date range">
              <BarList items={treatmentItems} emptyMessage="No treatment data for this period." />
            </ChartPanel>
            <ChartPanel title="Patient registrations" description="New active patient records grouped by month">
              <MonthlyTrend data={reports.patients.monthly} label="Patients" />
            </ChartPanel>
          </div>

          <div className="reports-content-grid">
            <ChartPanel title="Patient insights" description="Patient counts are clearly separated by time scope">
              <div className="reports-detail-row">
                <span>Registered patients · all time</span>
                <strong>{reports.patients.totalActive}</strong>
              </div>
              <div className="reports-detail-row">
                <span>New patient registrations · selected range</span>
                <strong>{reports.patients.newPatients}</strong>
              </div>
              <div className="reports-detail-row">
                <span>WhatsApp consent · all time</span>
                <strong>{reports.patients.whatsappConsent}</strong>
              </div>
              {appliedRange.from || appliedRange.to ? (
                <div className="reports-detail-row">
                  <span>Consented among new patients · selected range</span>
                  <strong>{reports.patients.periodWhatsappConsent}</strong>
                </div>
              ) : null}
              <div className="reports-detail-row">
                <span>Pending identity reviews · current</span>
                <strong>{reports.patients.pendingIdentityReviews}</strong>
              </div>
            </ChartPanel>
            <ChartPanel title="Patient feedback" description="Submitted ratings in the selected date range">
              <div className="reports-feedback-summary">
                <div><strong>{reports.feedback.averageRating}</strong><span>Average rating / 5</span></div>
                <div><strong>{reports.feedback.fiveStarPercentage}%</strong><span>Five-star feedback</span></div>
                <div><strong>{reports.feedback.total}</strong><span>Total submissions</span></div>
              </div>
              <BarList items={ratingItems} colors={ratingColors} emptyMessage="No feedback submissions for this period." />
            </ChartPanel>
          </div>

          <ChartPanel
            title="WhatsApp notification activity"
            description="These figures describe mock notification simulations and logging only—not messages delivered to patients."
            className="reports-whatsapp-panel"
          >
            <div className="reports-stat-grid reports-whatsapp-stats">
              <StatCard title="Successful simulations" value={reports.whatsapp.SIMULATED} description="Mock only · not actual deliveries" tone="green" />
              <StatCard title="Failed notifications" value={reports.whatsapp.MOCK_FAILED} description="Mock notification failures" tone="red" />
              <StatCard title="Logging errors" value={reports.whatsapp.LOG_ERROR} description="Log write errors" tone="gold" />
              <StatCard title="Retry attempts" value={reports.whatsapp.totalRetries} description="Recorded retry attempts" tone="blue" />
            </div>
            <h4 className="reports-subheading">Notification status distribution</h4>
            <BarList items={whatsappItems} colors={whatsappColors} emptyMessage="No notification logs for this period." />
          </ChartPanel>
        </>
      )}
    </section>
  );
}

export default Reports;
