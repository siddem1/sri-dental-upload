import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Search,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "./api.js";
import "./Patients.css";

const PAGE_SIZE = 20;
const HISTORY_PAGE_SIZE = 8;

function Patients({ onAppointmentsChanged }) {
  const [patients, setPatients] = useState([]);
  const [stats, setStats] = useState({});
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [reviewQueue, setReviewQueue] = useState([]);
  const [activeTab, setActiveTab] = useState("patients");
  const [search, setSearch] = useState("");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [patientDetail, setPatientDetail] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({ fullName: "", phone: "", email: "" });
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialogRef = useRef(null);
  const returnFocusRef = useRef(null);
  const savingRef = useRef(false);
  const patientRequestRef = useRef(0);
  const detailRequestRef = useRef(0);
  savingRef.current = saving;

  const loadPatients = useCallback(async () => {
    const requestId = ++patientRequestRef.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (search.trim()) params.set("search", search.trim());
      if (reviewFilter !== "all") params.set("reviewStatus", reviewFilter);
      const [result, queueResult] = await Promise.all([
        apiRequest(`/patients?${params.toString()}`),
        apiRequest("/patients/duplicate-reviews"),
      ]);
      if (requestId !== patientRequestRef.current) return;
      setPatients(result.patients);
      setStats(result.stats);
      setPagination(result.pagination);
      setReviewQueue(queueResult.patients);
    } catch (requestError) {
      if (requestId !== patientRequestRef.current) return;
      setError(requestError.message);
    } finally {
      if (requestId === patientRequestRef.current) setLoading(false);
    }
  }, [page, reviewFilter, search]);

  const loadPatientDetail = useCallback(async (id, currentHistoryPage) => {
    const requestId = ++detailRequestRef.current;
    setDetailLoading(true);
    setError("");
    try {
      const result = await apiRequest(
        `/patients/${id}?historyPage=${currentHistoryPage}&historyLimit=${HISTORY_PAGE_SIZE}`
      );
      if (requestId !== detailRequestRef.current) return;
      setPatientDetail(result);
      setEditForm({
        fullName: result.patient.fullName,
        phone: result.patient.phone,
        email: result.patient.email || "",
      });
    } catch (requestError) {
      if (requestId !== detailRequestRef.current) return;
      setError(requestError.message);
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadPatients, search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadPatients, search]);

  useEffect(() => {
    if (selectedId) loadPatientDetail(selectedId, historyPage);
  }, [historyPage, loadPatientDetail, selectedId]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const dialog = dialogRef.current;
    const focusable = () => dialog?.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ) || [];
    focusable()[0]?.focus();
    function onKeyDown(event) {
      if (event.key === "Escape" && !savingRef.current) {
        setSelectedId(null);
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(focusable());
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
        event.preventDefault();
        items[0].focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      returnFocusRef.current?.focus();
    };
  }, [selectedId]);

  function openPatient(id) {
    returnFocusRef.current = document.activeElement;
    setSelectedId(id);
    setPatientDetail(null);
    setHistoryPage(1);
    setEditMode(false);
    setError("");
  }

  function changePage(nextPage) {
    setPage(nextPage);
  }

  async function saveContact(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest(`/patients/${selectedId}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setNotice(result.message);
      setEditMode(false);
      await Promise.all([
        loadPatientDetail(selectedId, historyPage),
        loadPatients(),
        onAppointmentsChanged(),
      ]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function resolveReview(patient, decision, targetPatientId) {
    const question = decision === "link"
      ? "Link this profile's appointments to the selected patient? The original profile will be retained."
      : "Mark these profiles as separate patients?";
    if (!window.confirm(question)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest(`/patients/${patient._id}/duplicate-review`, {
        method: "POST",
        body: JSON.stringify({ decision, targetPatientId }),
      });
      setNotice(result.message);
      await loadPatients();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const totalPages = pagination.totalPages || 1;

  return (
    <div className="sd-patients">
      <section className="patient-stats admin-stats" aria-label="Patient statistics">
        <article className="patient-stat-card">
          <span className="patient-stat-icon"><Users size={20} /></span>
          <div><p>Active patient profiles</p><strong>{stats.totalPatients || 0}</strong></div>
        </article>
        <article className="patient-stat-card">
          <span className="patient-stat-icon patient-stat-blue"><Users size={20} /></span>
          <div><p>New this month</p><strong>{stats.newThisMonth || 0}</strong></div>
        </article>
        <article className="patient-stat-card">
          <span className="patient-stat-icon patient-stat-amber"><ShieldAlert size={20} /></span>
          <div><p>Duplicate reviews needed</p><strong>{stats.needsDuplicateReview || 0}</strong></div>
        </article>
        <article className="patient-stat-card">
          <span className="patient-stat-icon patient-stat-blue"><Eye size={20} /></span>
          <div><p>Linked appointments</p><strong>{stats.linkedAppointments || 0}</strong></div>
        </article>
      </section>

      <section className="sd-panel patient-panel admin-panel">
        <div className="patient-tabs" role="tablist" aria-label="Patient records">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "patients"}
            className={activeTab === "patients" ? "patient-tab-active" : ""}
            onClick={() => setActiveTab("patients")}
          >
            Patient profiles
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "reviews"}
            className={activeTab === "reviews" ? "patient-tab-active" : ""}
            onClick={() => setActiveTab("reviews")}
          >
            Duplicate review <span>{reviewQueue.length}</span>
          </button>
        </div>

        {notice && <p className="patient-notice" role="status">{notice}</p>}
        {error && !selectedId && <p className="patient-error" role="alert">{error}</p>}

        {activeTab === "patients" ? (
          <>
            <div className="patient-toolbar">
              <div className="patient-search">
                <Search size={18} />
                <input
                  type="search"
                  aria-label="Search patients by name, phone or email"
                  placeholder="Search name, mobile or email..."
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <label className="patient-filter">
                Duplicate status
                <select
                  value={reviewFilter}
                  onChange={(event) => {
                    setReviewFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All profiles</option>
                  <option value="clear">No review needed</option>
                  <option value="pending">Review needed</option>
                  <option value="resolved_distinct">Confirmed separate</option>
                </select>
              </label>
            </div>

            {loading ? (
              <div className="patient-loading" role="status">Loading protected patient records...</div>
            ) : (
              <div className="patient-table-wrap admin-table-wrapper">
                <table className="sd-table admin-table patient-table">
                  <thead>
                    <tr><th>Patient</th><th>Mobile</th><th>Email</th><th>Appointments</th><th>Identity review</th><th>Profile</th></tr>
                  </thead>
                  <tbody>
                    {patients.map((patient) => (
                      <tr key={patient._id}>
                        <td><strong>{patient.fullName}</strong><small>Added {new Date(patient.createdAt).toLocaleDateString()}</small></td>
                        <td>{patient.phone}</td>
                        <td>{patient.email || "Not provided"}</td>
                        <td>{patient.appointmentCount}</td>
                        <td>
                          <span className={`patient-review-badge status-badge ${patient.identityReviewStatus}`}>
                            {patient.identityReviewStatus === "pending"
                              ? "Review needed"
                              : patient.identityReviewStatus === "resolved_distinct"
                                ? "Separate profile"
                                : "Clear"}
                          </span>
                        </td>
                        <td><button type="button" className="sd-action patient-view-button" onClick={() => openPatient(patient._id)}>View</button></td>
                      </tr>
                    ))}
                    {!patients.length && <tr><td colSpan={6}>No patient profiles match this search.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}

            <div className="patient-pagination" aria-label="Patient list pagination">
              <span>{pagination.total || 0} patient profiles</span>
              <div>
                <button type="button" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => changePage(page - 1)}><ChevronLeft size={17} /> Previous</button>
                <span>Page {page} of {totalPages}</span>
                <button type="button" aria-label="Next page" disabled={page >= totalPages || loading} onClick={() => changePage(page + 1)}>Next <ChevronRight size={17} /></button>
              </div>
            </div>
          </>
        ) : (
          <div className="patient-review-list">
            <p className="patient-help">
              Shared phone numbers or emails are not merged automatically. Review each match and explicitly link a profile or confirm that they are separate patients.
            </p>
            {loading ? (
              <div className="patient-loading" role="status">Loading duplicate review queue...</div>
            ) : reviewQueue.map((patient) => (
              <article className="patient-review-card" key={patient._id}>
                <div className="patient-review-source">
                  <span className="patient-review-badge pending">Review needed</span>
                  <h3>{patient.fullName}</h3>
                  <p>{patient.phone} · {patient.email || "No email"}</p>
                  <small>Profile created {new Date(patient.createdAt).toLocaleString()}</small>
                </div>
                <div className="patient-review-candidates">
                  <strong>Possible matches</strong>
                  {patient.possibleDuplicatePatientIds?.map((candidate) => (
                    <div className="patient-candidate" key={candidate._id}>
                      <span>{candidate.fullName}<small>{candidate.phone} · {candidate.email || "No email"}</small></span>
                      <button type="button" className="sd-action" disabled={saving} onClick={() => resolveReview(patient, "link", candidate._id)}>
                        Link history
                      </button>
                    </div>
                  ))}
                  {!patient.possibleDuplicatePatientIds?.length && <span className="patient-help">No active matching profile remains.</span>}
                </div>
                <button type="button" className="patient-distinct-button" disabled={saving} onClick={() => resolveReview(patient, "distinct")}>
                  Confirm separate patient
                </button>
              </article>
            ))}
            {!loading && !reviewQueue.length && <p className="patient-empty-reviews">No duplicate identity reviews are waiting.</p>}
          </div>
        )}
      </section>

      {selectedId && (
        <div className="patient-dialog-backdrop admin-modal-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setSelectedId(null);
        }}>
          <section ref={dialogRef} className="patient-dialog admin-modal" role="dialog" aria-modal="true" aria-labelledby="patient-dialog-title">
            <header className="patient-dialog-header">
              <div>
                <span>CONFIDENTIAL PATIENT PROFILE</span>
                <h2 id="patient-dialog-title">{patientDetail?.patient.fullName || "Patient profile"}</h2>
              </div>
              <button type="button" aria-label="Close patient profile" disabled={saving} onClick={() => setSelectedId(null)}><X size={21} /></button>
            </header>

            {error && <p className="patient-error" role="alert">{error}</p>}
            {detailLoading || !patientDetail ? (
              <div className="patient-loading" role="status">Loading patient details...</div>
            ) : (
              <>
                <div className="patient-profile-summary">
                  <span className={`patient-review-badge status-badge ${patientDetail.patient.identityReviewStatus}`}>
                    {patientDetail.patient.identityReviewStatus === "pending" ? "Duplicate review needed" : "Profile active"}
                  </span>
                  <p>Created {new Date(patientDetail.patient.createdAt).toLocaleDateString()}</p>
                  <p>Privacy acknowledgement: {patientDetail.patient.privacyConsentAt ? new Date(patientDetail.patient.privacyConsentAt).toLocaleString() : "Not recorded"}</p>
                  <p>WhatsApp consent: {patientDetail.patient.whatsappConsent ? `Yes · ${patientDetail.patient.whatsappConsentAt ? new Date(patientDetail.patient.whatsappConsentAt).toLocaleString() : ""}` : "No"}</p>
                </div>

                <div className="patient-contact-heading">
                  <h3>Contact details</h3>
                  {!editMode && <button type="button" className="patient-edit-button" onClick={() => setEditMode(true)}><Pencil size={15} /> Edit contact</button>}
                </div>
                {editMode ? (
                  <form className="patient-contact-form" onSubmit={saveContact}>
                    <label>Full name<input value={editForm.fullName} onChange={(event) => setEditForm({ ...editForm, fullName: event.target.value })} required minLength={2} maxLength={100} /></label>
                    <label>Mobile number<input type="tel" value={editForm.phone} onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })} required placeholder="+919876543210" /></label>
                    <label>Email (optional)<input type="email" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} /></label>
                    <div className="patient-dialog-actions">
                      <button type="button" className="patient-secondary-button" disabled={saving} onClick={() => setEditMode(false)}>Cancel</button>
                      <button type="submit" className="sd-action" disabled={saving}>{saving ? "Saving..." : "Save contact"}</button>
                    </div>
                  </form>
                ) : (
                  <div className="patient-contact-grid">
                    <div><span>Mobile</span><strong>{patientDetail.patient.phone}</strong></div>
                    <div><span>Email</span><strong>{patientDetail.patient.email || "Not provided"}</strong></div>
                  </div>
                )}

                <div className="patient-history-heading">
                  <h3>Appointment history</h3>
                  <span>{patientDetail.appointmentPagination.total} total</span>
                </div>
                <div className="patient-history-list">
                  {patientDetail.appointments.map((appointment) => {
                    const status = appointment.status || "Pending Admin Review";
                    return (
                      <article key={appointment._id}>
                        <div>
                          <strong>{appointment.referenceId || "Legacy appointment"} · {appointment.treatment}</strong>
                          <span>{appointment.patientName} · {appointment.phone}</span>
                          <span>Requested: {appointment.requestedDate || appointment.appointmentDate} · {appointment.requestedTime || appointment.appointmentTime}</span>
                          {appointment.confirmedDate && <span>Confirmed: {appointment.confirmedDate} · {appointment.confirmedTime}</span>}
                        </div>
                        <span className={`sd-status status-badge ${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span>
                      </article>
                    );
                  })}
                  {!patientDetail.appointments.length && <p>No appointments are linked to this profile.</p>}
                </div>
                {patientDetail.appointmentPagination.totalPages > 1 && (
                  <div className="patient-history-pagination">
                    <button type="button" disabled={historyPage <= 1 || detailLoading} onClick={() => setHistoryPage((current) => current - 1)}><ChevronLeft size={16} /> Previous</button>
                    <span>Page {historyPage} of {patientDetail.appointmentPagination.totalPages}</span>
                    <button type="button" disabled={historyPage >= patientDetail.appointmentPagination.totalPages || detailLoading} onClick={() => setHistoryPage((current) => current + 1)}>Next <ChevronRight size={16} /></button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default Patients;
