import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Stethoscope, X } from "lucide-react";
import { apiRequest } from "./api.js";
import "./Operations.css";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function blankForm(settings) {
  const clinicHours = settings?.workingHours || [];
  return {
    name: "",
    specialization: "",
    phone: "",
    email: "",
    appointmentDurationMinutes: "",
    workingDays: DAYS.map((_, dayOfWeek) => {
      const hours = clinicHours.find((item) => item.dayOfWeek === dayOfWeek);
      return {
        dayOfWeek,
        isWorking: Boolean(hours?.isOpen),
        startTime: hours?.startTime || "",
        endTime: hours?.endTime || "",
      };
    }),
    availableDatesText: "",
    unavailableDatesText: "",
    holidaysText: "",
    blockedSlots: [],
  };
}

function toForm(dentist, settings) {
  const form = blankForm(settings);
  if (!dentist) return form;
  const hasCustomWorkingDays = Boolean(dentist.workingDays?.length);
  return {
    ...form,
    name: dentist.name,
    specialization: dentist.specialization,
    phone: dentist.phone || "",
    email: dentist.email || "",
    appointmentDurationMinutes: dentist.appointmentDurationMinutes || "",
    workingDays: hasCustomWorkingDays
      ? DAYS.map((_, dayOfWeek) =>
        dentist.workingDays.find((item) => item.dayOfWeek === dayOfWeek) || {
          ...form.workingDays[dayOfWeek],
          isWorking: false,
        }
      )
      : form.workingDays,
    availableDatesText: dentist.availableDates?.join(", ") || "",
    unavailableDatesText: dentist.unavailableDates?.join(", ") || "",
    holidaysText: dentist.holidays?.join(", ") || "",
    blockedSlots: dentist.blockedSlots || [],
  };
}

function parseDateList(value) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function DentistManagement() {
  const [dentists, setDentists] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [clinicSettings, setClinicSettings] = useState(null);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(blankForm());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadDentists = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [result, settingsResult] = await Promise.all([
        apiRequest("/dentists?active=all"),
        apiRequest("/clinic-settings"),
      ]);
      setDentists(result.dentists);
      setClinicSettings(settingsResult.settings);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDentists();
  }, [loadDentists]);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function updateWorkingDay(dayOfWeek, key, value) {
    setForm((current) => ({
      ...current,
      workingDays: current.workingDays.map((day) =>
        day.dayOfWeek === dayOfWeek ? { ...day, [key]: value } : day
      ),
    }));
  }

  function updateBlockedSlot(index, key, value) {
    setForm((current) => ({
      ...current,
      blockedSlots: current.blockedSlots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, [key]: value } : slot
      ),
    }));
  }

  function payload() {
    const { availableDatesText, unavailableDatesText, holidaysText, ...values } = form;
    return {
      ...values,
      appointmentDurationMinutes: values.appointmentDurationMinutes
        ? Number(values.appointmentDurationMinutes)
        : null,
      workingDays: values.workingDays.filter((day) => day.isWorking),
      availableDates: parseDateList(availableDatesText),
      unavailableDates: parseDateList(unavailableDatesText),
      holidays: parseDateList(holidaysText),
    };
  }

  async function saveDentist(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = payload();
      const endpoint = modal.dentist
        ? `/dentists/${modal.dentist._id}`
        : "/dentists";
      const result = await apiRequest(endpoint, {
        method: modal.dentist ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      setNotice(result.message || "Dentist information saved.");
      setModal(null);
      await loadDentists();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(dentist) {
    if (!window.confirm(`Deactivate ${dentist.name}? Upcoming confirmed appointments must be reassigned first.`)) return;
    setError("");
    try {
      const result = await apiRequest(`/dentists/${dentist._id}`, { method: "DELETE" });
      setNotice(result.message || `${dentist.name} was deactivated.`);
      await loadDentists();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function reactivate(dentist) {
    setError("");
    try {
      await apiRequest(`/dentists/${dentist._id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: true }),
      });
      setNotice(`${dentist.name} was activated.`);
      await loadDentists();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function showAppointments(dentist) {
    setError("");
    try {
      const result = await apiRequest(`/dentists/${dentist._id}/appointments`);
      setAppointments(result.appointments);
      setModal({ appointmentsFor: dentist });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="sd-operations">
      <section className="sd-panel admin-panel">
        <div className="sd-panel-heading">
          <div className="operations-title"><Stethoscope size={22} /><h2>Dentists</h2></div>
          <button type="button" className="sd-action admin-btn operations-add" onClick={() => {
            setForm(blankForm(clinicSettings));
            setModal({ dentist: null });
            setError("");
          }} disabled={loading || !clinicSettings}><Plus size={17} /> Add dentist</button>
        </div>
        <p className="operations-intro">Manage dentist profiles, weekly schedules, unavailable dates, blocked slots and appointment duration overrides.</p>
        {notice && <p className="operations-notice" role="status">{notice}</p>}
        {error && <p className="operations-error" role="alert">{error}</p>}
        {loading ? <p role="status">Loading dentist records...</p> : (
          <div className="operations-table-wrap admin-table-wrapper">
            <table className="sd-table admin-table operations-table">
              <thead><tr><th>Dentist</th><th>Specialization</th><th>Contact</th><th>Status</th><th>Appointments</th><th>Actions</th></tr></thead>
              <tbody>
                {dentists.map((dentist) => (
                  <tr key={dentist._id}>
                    <td><strong>{dentist.name}</strong></td>
                    <td>{dentist.specialization}</td>
                    <td>{dentist.phone || dentist.email || "—"}</td>
                    <td><span className={`operations-status status-badge ${dentist.isActive ? "active" : "inactive"}`}>{dentist.isActive ? "Active" : "Inactive"}</span></td>
                    <td>{dentist.assignedAppointments}</td>
                    <td>
                      <div className="operations-actions">
                        <button type="button" onClick={() => showAppointments(dentist)}>Appointments</button>
                        <button type="button" onClick={() => {
                          setForm(toForm(dentist, clinicSettings));
                          setModal({ dentist });
                          setError("");
                        }}><Pencil size={15} /> Edit</button>
                        {dentist.isActive
                          ? <button type="button" className="danger" onClick={() => deactivate(dentist)}>Deactivate</button>
                          : <button type="button" onClick={() => reactivate(dentist)}>Activate</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {!dentists.length && <tr><td colSpan={6}>No dentist records have been added.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal?.dentist !== undefined && (
        <div className="operations-backdrop admin-modal-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setModal(null);
        }}>
          <section className="operations-modal admin-modal" role="dialog" aria-modal="true" aria-labelledby="dentist-modal-title">
            <div className="operations-modal-heading">
              <h2 id="dentist-modal-title">{modal.dentist ? "Edit dentist" : "Add dentist"}</h2>
              <button type="button" aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button>
            </div>
            <form onSubmit={saveDentist} className="operations-form">
              <div className="operations-form-grid">
                <label>Full name<input name="name" value={form.name} onChange={updateField} required minLength={2} maxLength={100} /></label>
                <label>Specialization<input name="specialization" value={form.specialization} onChange={updateField} required maxLength={100} /></label>
                <label>Phone<input name="phone" value={form.phone} onChange={updateField} maxLength={20} /></label>
                <label>Email<input type="email" name="email" value={form.email} onChange={updateField} maxLength={254} /></label>
                <label>Appointment duration override (minutes)<input type="number" min="5" max="480" name="appointmentDurationMinutes" value={form.appointmentDurationMinutes} onChange={updateField} placeholder="Use clinic/service setting" /></label>
              </div>

              <h3>Weekly working hours</h3>
              <div className="operations-days">
                {form.workingDays.map((day) => (
                  <div className="operations-day" key={day.dayOfWeek}>
                    <label className="operations-check"><input type="checkbox" checked={day.isWorking} onChange={(event) => updateWorkingDay(day.dayOfWeek, "isWorking", event.target.checked)} />{DAYS[day.dayOfWeek]}</label>
                    <input aria-label={`${DAYS[day.dayOfWeek]} start`} type="time" value={day.startTime} disabled={!day.isWorking} onChange={(event) => updateWorkingDay(day.dayOfWeek, "startTime", event.target.value)} />
                    <input aria-label={`${DAYS[day.dayOfWeek]} end`} type="time" value={day.endTime} disabled={!day.isWorking} onChange={(event) => updateWorkingDay(day.dayOfWeek, "endTime", event.target.value)} />
                  </div>
                ))}
              </div>

              <div className="operations-form-grid">
                <label>Available dates (comma-separated, optional)<input value={form.availableDatesText} onChange={(event) => setForm((current) => ({ ...current, availableDatesText: event.target.value }))} placeholder="YYYY-MM-DD, YYYY-MM-DD" /></label>
                <label>Unavailable dates / holidays<input value={form.unavailableDatesText} onChange={(event) => setForm((current) => ({ ...current, unavailableDatesText: event.target.value }))} placeholder="YYYY-MM-DD, YYYY-MM-DD" /></label>
                <label>Additional holidays<input value={form.holidaysText} onChange={(event) => setForm((current) => ({ ...current, holidaysText: event.target.value }))} placeholder="YYYY-MM-DD, YYYY-MM-DD" /></label>
              </div>

              <div className="operations-subheading">
                <h3>Blocked time slots</h3>
                <button type="button" onClick={() => setForm((current) => ({ ...current, blockedSlots: [...current.blockedSlots, { date: "", startTime: "", endTime: "", reason: "" }] }))}><Plus size={15} /> Add blocked slot</button>
              </div>
              {form.blockedSlots.map((slot, index) => (
                <div className="operations-blocked-slot" key={`${index}-${slot.date}`}>
                  <input aria-label="Blocked date" type="date" value={slot.date} onChange={(event) => updateBlockedSlot(index, "date", event.target.value)} required />
                  <input aria-label="Blocked start time" type="time" value={slot.startTime} onChange={(event) => updateBlockedSlot(index, "startTime", event.target.value)} required />
                  <input aria-label="Blocked end time" type="time" value={slot.endTime} onChange={(event) => updateBlockedSlot(index, "endTime", event.target.value)} required />
                  <input aria-label="Blocked slot reason" value={slot.reason} onChange={(event) => updateBlockedSlot(index, "reason", event.target.value)} placeholder="Reason (optional)" />
                  <button type="button" aria-label="Remove blocked slot" onClick={() => setForm((current) => ({ ...current, blockedSlots: current.blockedSlots.filter((_, itemIndex) => itemIndex !== index) }))}><X size={17} /></button>
                </div>
              ))}

              <div className="operations-modal-actions">
                <button type="button" className="operations-cancel" disabled={saving} onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="sd-action admin-btn" disabled={saving}>{saving ? "Saving..." : "Save dentist"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {modal?.appointmentsFor && (
        <div className="operations-backdrop admin-modal-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setModal(null);
        }}>
          <section className="operations-modal admin-modal" role="dialog" aria-modal="true" aria-labelledby="dentist-appointments-title">
            <div className="operations-modal-heading">
              <h2 id="dentist-appointments-title">{modal.appointmentsFor.name} appointments</h2>
              <button type="button" aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button>
            </div>
            <div className="operations-assigned-list">
              {appointments.map((appointment) => (
                <div key={appointment._id}>
                  <strong>{appointment.referenceId} · {appointment.patientName}</strong>
                  <span>{appointment.confirmedDate || appointment.requestedDate} · {appointment.confirmedTime || appointment.requestedTime} · {appointment.status}</span>
                </div>
              ))}
              {!appointments.length && <p>No appointments are assigned to this dentist.</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default DentistManagement;
