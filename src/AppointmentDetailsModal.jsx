import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle, Clock3, Phone, X } from "lucide-react";
import { apiRequest } from "./api.js";
import WhatsAppButton from "./components/WhatsAppButton.jsx";
import "./AppointmentDetailsModal.css";

function AppointmentDetailsModal({
  appointmentId,
  currentAppointment,
  onClose,
  onUpdated,
  onOpenScheduling,
}) {
  const [appointment, setAppointment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [feedbackUrl, setFeedbackUrl] = useState("");

  async function loadAppointment() {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest(`/appointments/${appointmentId}`);
      setAppointment(result.appointment);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAppointment();
  }, [appointmentId]);

  useEffect(() => {
    if (!currentAppointment) return;
    setAppointment((current) => current && ({
      ...current,
      patientId: currentAppointment.patientId,
      patientName: currentAppointment.patientName,
      phone: currentAppointment.phone,
      email: currentAppointment.email,
      whatsappConsent: currentAppointment.whatsappConsent,
      whatsappConsentAt: currentAppointment.whatsappConsentAt,
      bookingContact: currentAppointment.bookingContact || current.bookingContact,
    }));
  }, [
    currentAppointment?.bookingContact,
    currentAppointment?.email,
    currentAppointment?.patientId,
    currentAppointment?.patientName,
    currentAppointment?.phone,
    currentAppointment?.whatsappConsent,
    currentAppointment?.whatsappConsentAt,
  ]);

  async function updateStatus(status) {
    if (["Cancelled", "No-show"].includes(status) &&
      !window.confirm(`Record this appointment as ${status.toLowerCase()}?`)) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest(`/appointments/${appointmentId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setAppointment(result.appointment);
      if (status === "Completed") setFeedbackUrl(result.feedbackUrl || "");
      await onUpdated();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function requestFeedbackLink() {
    const result = await apiRequest(`/feedback/appointments/${appointmentId}/link`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    setFeedbackUrl(result.feedbackUrl);
    return result.feedbackUrl;
  }

  async function requestReschedule() {
    if (!window.confirm("Record that the customer requested a change to this confirmed appointment?")) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest(`/appointments/${appointmentId}/request-reschedule`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setAppointment(result.appointment);
      await onUpdated();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function recordAcceptance(proposalId) {
    if (!window.confirm("Confirm that the customer accepted this proposed slot? This will verify availability again.")) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest(`/appointments/${appointmentId}/accept-proposal`, {
        method: "POST",
        body: JSON.stringify({ proposalId }),
      });
      setAppointment(result.appointment);
      await onUpdated();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const status = appointment?.status;
  const canNoShow = appointment?.confirmedStartAt &&
    new Date(appointment.confirmedStartAt) <= new Date();
  const activeProposals = appointment?.proposals?.filter(
    (proposal) => proposal.responseStatus === "offered" && new Date(proposal.expiresAt) > new Date()
  ) || [];

  return (
    <div className="sd-appointment-modal-backdrop admin-modal-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="sd-appointment-modal admin-modal" role="dialog" aria-modal="true" aria-labelledby="appointment-details-heading">
        <div className="sd-appointment-modal-header">
          <div>
            <span className="sd-appointment-modal-kicker">APPOINTMENT RECORD</span>
            <h2 id="appointment-details-heading">{loading ? "Loading appointment..." : appointment?.referenceId || "Appointment details"}</h2>
          </div>
          <button type="button" aria-label="Close appointment details" onClick={onClose}><X size={21} /></button>
        </div>

        {error && <p className="sd-appointment-error" role="alert">{error}</p>}
        {loading && <div className="sd-appointment-loading" role="status">Loading protected patient details...</div>}
        {!loading && appointment && (
          <>
            <div className="sd-appointment-summary">
              <span className={`sd-status status-badge ${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span>
              <h3>{appointment.patientName}</h3>
              <p>{appointment.treatment}</p>
            </div>

            <div className="sd-appointment-detail-grid">
              <div><span>Mobile</span><a href={`tel:${appointment.phone}`}><Phone size={15} />{appointment.phone}</a></div>
              <div><span>Email</span><strong>{appointment.email || "Not provided"}</strong></div>
              <div><span>Requested date and time</span><strong>{appointment.requestedDate || appointment.appointmentDate} · {appointment.requestedTime || appointment.appointmentTime}</strong></div>
              <div><span>Confirmed date and time</span><strong>{appointment.confirmedDate ? `${appointment.confirmedDate} · ${appointment.confirmedTime}` : "Not confirmed"}</strong></div>
              <div><span>Dentist</span><strong>{appointment.dentistId?.name || "Not assigned"}</strong></div>
              <div><span>Room / resource</span><strong>{appointment.resourceId || "Not assigned"}</strong></div>
              <div><span>Duration</span><strong>{appointment.durationMinutes ? `${appointment.durationMinutes} minutes` : "Uses clinic configuration"}</strong></div>
              <div><span>Submitted</span><strong>{new Date(appointment.createdAt).toLocaleString()}</strong></div>
            </div>

            {appointment.message && (
              <div className="sd-appointment-notes"><span>Customer notes</span><p>{appointment.message}</p></div>
            )}

            <div className="sd-appointment-consent">
              <span>Privacy acknowledgement: {appointment.privacyConsentAt ? new Date(appointment.privacyConsentAt).toLocaleString() : "Legacy record / not recorded"}</span>
              <span>WhatsApp consent: {appointment.whatsappConsent ? `Yes · ${new Date(appointment.whatsappConsentAt).toLocaleString()}` : "No"}</span>
            </div>

            {activeProposals.length > 0 && (
              <div className="sd-appointment-proposals">
                <h3>Proposed alternatives</h3>
                {activeProposals.map((proposal) => (
                  <div key={proposal.proposalId}>
                    <span>{proposal.date} at {proposal.time} · expires {new Date(proposal.expiresAt).toLocaleString()}</span>
                    <button type="button" className="sd-action" disabled={saving} onClick={() => recordAcceptance(proposal.proposalId)}>
                      Record staff-assisted acceptance
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="sd-appointment-history">
              <h3>Status history</h3>
              {appointment.statusHistory?.slice().reverse().map((entry, index) => (
                <div key={`${entry.changedAt}-${index}`}>
                  <strong>{entry.toStatus}</strong>
                  <span>{new Date(entry.changedAt).toLocaleString()} · {entry.actorType}</span>
                  {entry.notes && <small>{entry.notes}</small>}
                </div>
              ))}
            </div>

            <div className="sd-appointment-actions">
              <WhatsAppButton
                appointment={appointment}
                feedbackUrl={feedbackUrl}
                onRequestFeedbackLink={requestFeedbackLink}
              />
              {["Pending Admin Review", "Reschedule Requested"].includes(status) && (
                <button type="button" className="sd-action" onClick={() => {
                  onClose();
                  onOpenScheduling();
                }}><CalendarClock size={16} /> Assign / propose slot</button>
              )}
              {status === "Awaiting Customer Confirmation" && (
                <button type="button" className="sd-action" onClick={() => {
                  onClose();
                  onOpenScheduling();
                }}><Clock3 size={16} /> Review proposal status</button>
              )}
              {status === "Confirmed" && (
                <>
                  <button type="button" className="sd-action" disabled={saving} onClick={() => updateStatus("Checked In")}>Mark checked in</button>
                  <button type="button" className="sd-action sd-action-outline" disabled={saving} onClick={requestReschedule}>Record reschedule request</button>
                  {canNoShow && <button type="button" className="sd-action sd-action-danger" disabled={saving} onClick={() => updateStatus("No-show")}>Mark no-show</button>}
                  <button type="button" className="sd-action sd-action-danger" disabled={saving} onClick={() => updateStatus("Cancelled")}>Cancel appointment</button>
                </>
              )}
              {status === "Checked In" && (
                <button type="button" className="sd-action" disabled={saving} onClick={() => updateStatus("Completed")}><CheckCircle size={16} /> Mark completed</button>
              )}
              {["Pending Admin Review", "Awaiting Customer Confirmation", "Reschedule Requested"].includes(status) && (
                <button type="button" className="sd-action sd-action-danger" disabled={saving} onClick={() => updateStatus("Cancelled")}>Cancel request</button>
              )}
              {saving && <span className="sd-appointment-saving">Saving update...</span>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default AppointmentDetailsModal;
