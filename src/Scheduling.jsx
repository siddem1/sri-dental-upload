import { useEffect, useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import { CalendarDays, Clipboard, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "./api.js";
import { calendarEventTitle, schedulingOptionLabel } from "./appointmentDisplay.js";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import "./Scheduling.css";

const EMPTY_SLOT = { date: "", time: "", dentistId: "", resourceId: "" };

function slotKey(slot) {
  return [slot.date, slot.time, slot.dentistId, slot.resourceId || ""].join("|");
}

function slotAvailabilityKey(slot, treatment, appointmentId) {
  return JSON.stringify([
    appointmentId || "",
    slot.date,
    slot.time,
    slot.dentistId,
    slot.resourceId || "",
    treatment || "",
  ]);
}

function requestSlotAvailability(slot, treatment) {
  const query = new URLSearchParams({
    date: slot.date,
    time: slot.time,
    dentistId: slot.dentistId,
    treatment: treatment || "",
  });
  if (slot.resourceId) query.set("resourceId", slot.resourceId);
  return apiRequest(`/appointments/availability?${query.toString()}`);
}

function Scheduling({ appointments, onRefresh, onSelectAppointment }) {
  const [dentists, setDentists] = useState([]);
  const [settings, setSettings] = useState(null);
  const [appointmentId, setAppointmentId] = useState("");
  const [slot, setSlot] = useState(EMPTY_SLOT);
  const [alternatives, setAlternatives] = useState([]);
  const [createdLinks, setCreatedLinks] = useState([]);
  const [availability, setAvailability] = useState(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const activeDentists = dentists.filter((dentist) => dentist.isActive);
  const selectedDentist = activeDentists.find((dentist) => dentist._id === slot.dentistId);
  const selected = appointments.find((appointment) => appointment._id === appointmentId);
  const pending = appointments.filter((appointment) =>
    ["Pending Admin Review", "Reschedule Requested", "Awaiting Customer Confirmation"].includes(appointment.status)
  );
  const awaiting = appointments.filter((appointment) =>
    appointment.status === "Awaiting Customer Confirmation"
  );
  const availabilityKey = slot.date && slot.time && slot.dentistId
    ? slotAvailabilityKey(slot, selected?.treatment, selected?._id)
    : "";
  const currentAvailability = availability?.key === availabilityKey
    ? availability.result
    : null;
  const confirmDate = selected?.status === "Pending Admin Review"
    ? selected.requestedDate
    : selected?.status === "Reschedule Requested"
      ? selected.confirmedDate
      : "";
  const confirmTime = selected?.status === "Pending Admin Review"
    ? selected.requestedTime
    : selected?.status === "Reschedule Requested"
      ? selected.confirmedTime
      : "";
  const canConfirm = Boolean(
    selected &&
    confirmDate &&
    confirmTime &&
    slot.date === confirmDate &&
    slot.time === confirmTime &&
    currentAvailability?.available === true &&
    !availabilityLoading
  );

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest("/dentists"), apiRequest("/clinic-settings")])
      .then(([dentistResult, settingsResult]) => {
        if (!active) return;
        setDentists(dentistResult.dentists);
        setSettings(settingsResult.settings);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!slot.date || !slot.time || !slot.dentistId) {
      setAvailability(null);
      setAvailabilityLoading(false);
      return undefined;
    }
    let active = true;
    setAvailability(null);
    setAvailabilityLoading(true);
    const timer = window.setTimeout(() => {
      requestSlotAvailability(slot, selected?.treatment)
        .then((result) => {
          if (active) setAvailability({ key: availabilityKey, result });
        })
        .catch((requestError) => {
          if (active) {
            setAvailability({
              key: availabilityKey,
              result: { available: false, message: requestError.message },
            });
          }
        })
        .finally(() => {
          if (active) setAvailabilityLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [availabilityKey, selected?.treatment, slot.date, slot.dentistId, slot.resourceId, slot.time]);

  const events = useMemo(() => appointments
    .filter((appointment) =>
      appointment.status !== "Cancelled" &&
      appointment.confirmedStartAt &&
      appointment.confirmedEndAt
    )
    .map((appointment) => ({
      id: appointment._id,
      title: calendarEventTitle(appointment),
      start: appointment.confirmedStartAt,
      end: appointment.confirmedEndAt,
      backgroundColor: appointment.status === "Completed"
        ? "var(--admin-success)"
        : "var(--admin-primary)",
      borderColor: "transparent",
    })), [appointments]);

  function chooseAppointment(id) {
    setAppointmentId(id);
    setAlternatives([]);
    setCreatedLinks([]);
    setMessage("");
    setError("");
    const appointment = appointments.find((item) => item._id === id);
    setSlot({
      date: appointment?.requestedDate || appointment?.appointmentDate || "",
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(appointment?.requestedTime || "")
        ? appointment.requestedTime
        : "",
      dentistId: "",
      resourceId: "",
    });
  }

  function updateSlot(event) {
    setSlot((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError("");
    setMessage("");
  }

  function addAlternative() {
    setError("");
    if (!selected) {
      setError("Select an appointment request before adding a proposed slot.");
      return;
    }
    if (!slot.date || !slot.time || !slot.dentistId) {
      setError("Select a date, time and dentist before adding a proposed slot.");
      return;
    }
    if (availabilityLoading || currentAvailability?.available !== true) {
      setError("Wait for this slot to be verified as available before adding it.");
      return;
    }
    if (alternatives.length >= 5) {
      setError("You can propose up to five alternatives at a time.");
      return;
    }
    if (alternatives.some((item) => slotKey(item) === slotKey(slot))) {
      setError("That proposed slot is already in the list.");
      return;
    }
    setAlternatives((items) => [
      ...items,
      { ...slot, isAvailable: true, availabilityMessage: "" },
    ]);
    setMessage("");
  }

  async function confirmAppointment(event) {
    event.preventDefault();
    if (!selected) {
      setError("Select an appointment request.");
      return;
    }
    if (!canConfirm) {
      setError("Confirm only the original requested slot (or the existing confirmed slot for a reschedule) after availability is verified.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`/appointments/${selected._id}/confirm`, {
        method: "POST",
        body: JSON.stringify(slot),
      });
      setMessage(result.message);
      setAlternatives([]);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function sendAlternativeSlots() {
    if (!selected) {
      setError("Select an appointment request.");
      return;
    }
    if (alternatives.length === 0) {
      setError("Add at least one verified alternative slot.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const availabilityChecks = await Promise.all(alternatives.map(async (alternative) => {
        try {
          const result = await requestSlotAvailability(alternative, selected.treatment);
          return {
            ...alternative,
            isAvailable: result.available === true,
            startAt: result.startAt,
            endAt: result.endAt,
            availabilityMessage: result.available
              ? ""
              : result.message || "This slot is no longer available.",
          };
        } catch (requestError) {
          return {
            ...alternative,
            isAvailable: false,
            availabilityMessage: requestError.message,
          };
        }
      }));
      const acceptedSlots = [];
      const checkedAlternatives = availabilityChecks.map((alternative) => {
        if (!alternative.isAvailable) return alternative;
        const startAt = new Date(alternative.startAt).getTime();
        const endAt = new Date(alternative.endAt).getTime();
        const overlapsAcceptedSlot = acceptedSlots.some((accepted) => {
          const overlaps =
            startAt < new Date(accepted.endAt).getTime() &&
            endAt > new Date(accepted.startAt).getTime();
          return overlaps && (
            alternative.dentistId === accepted.dentistId ||
            (alternative.resourceId && alternative.resourceId === accepted.resourceId)
          );
        });
        if (overlapsAcceptedSlot) {
          return {
            ...alternative,
            isAvailable: false,
            availabilityMessage: "This slot conflicts with another selected alternative.",
          };
        }
        acceptedSlots.push(alternative);
        return alternative;
      });
      setAlternatives(checkedAlternatives);

      const validAlternatives = checkedAlternatives.filter((item) => item.isAvailable);
      const conflictingCount = checkedAlternatives.length - validAlternatives.length;
      if (validAlternatives.length === 0) {
        setError("None of the alternatives are currently available. Conflicting slots are highlighted below.");
        return;
      }

      const result = await apiRequest(`/appointments/${selected._id}/proposals`, {
        method: "POST",
        body: JSON.stringify({
          proposals: validAlternatives.map(({ date, time, dentistId, resourceId }) => ({
            date,
            time,
            dentistId,
            resourceId,
          })),
        }),
      });
      setCreatedLinks((links) => [...links, ...result.proposals]);
      const sentKeys = new Set(validAlternatives.map(slotKey));
      setAlternatives((items) => items.filter((item) => !sentKeys.has(slotKey(item))));
      setMessage(result.message);
      if (conflictingCount > 0) {
        setError(`${conflictingCount} conflicting alternative${conflictingCount === 1 ? " was" : "s were"} not sent and remain highlighted below.`);
      }
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function recordAcceptance(appointment, proposal) {
    if (!window.confirm("Confirm that the customer accepted this proposed slot?")) return;
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest(`/appointments/${appointment._id}/accept-proposal`, {
        method: "POST",
        body: JSON.stringify({ proposalId: proposal.proposalId }),
      });
      setMessage(result.message);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function issueResponseLink(appointment, proposal) {
    setError("");
    try {
      const result = await apiRequest(
        `/appointments/${appointment._id}/proposals/${proposal.proposalId}/link`,
        { method: "POST", body: JSON.stringify({}) }
      );
      setCreatedLinks((links) => [
        ...links.filter((item) => item.proposalId !== proposal.proposalId),
        {
          proposalId: proposal.proposalId,
          date: proposal.date,
          time: proposal.time,
          expiresAt: result.expiresAt,
          responseUrl: result.responseUrl,
        },
      ]);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function copyLink(link) {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Customer response link copied.");
    } catch {
      setError("Unable to copy the link. Copy it manually from the field.");
    }
  }

  const openHours = settings?.workingHours?.filter((item) => item.isOpen) || [];
  const slotMinTime = openHours.map((item) => item.startTime).sort()[0] || "00:00";
  const slotMaxTime = openHours.map((item) => item.endTime).sort().slice(-1)[0] || "24:00";
  const duration = settings?.defaultAppointmentDurationMinutes || 30;
  const slotDuration = `${String(Math.floor(duration / 60)).padStart(2, "0")}:${String(duration % 60).padStart(2, "0")}:00`;

  return (
    <div className="sd-scheduling">
      <section className="sd-panel admin-panel">
        <div className="schedule-heading">
          <CalendarDays size={25} />
          <h2>Appointment Scheduling</h2>
        </div>
        <p className="schedule-note">
          Requested preferences remain unchanged. Confirmations and proposed holds are checked against configured dentist and room availability.
        </p>

        {loading && <p role="status">Loading dentist and clinic availability...</p>}
        {!loading && activeDentists.length === 0 && (
          <p className="schedule-message schedule-warning">
            Add an active dentist before confirming or proposing an appointment slot.
          </p>
        )}

        <form className="schedule-form" onSubmit={confirmAppointment}>
          <label className="admin-field">
            Appointment request
            <select value={appointmentId} onChange={(event) => chooseAppointment(event.target.value)} required>
              <option value="">Select a pending request</option>
              {pending.map((appointment) => (
                <option key={appointment._id} value={appointment._id}>
                  {schedulingOptionLabel(appointment)}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            Dentist
            <select name="dentistId" value={slot.dentistId} onChange={updateSlot} required>
              <option value="">Select dentist</option>
              {activeDentists.map((dentist) => (
                <option key={dentist._id} value={dentist._id}>
                  {dentist.name} — {dentist.specialization}
                </option>
              ))}
            </select>
          </label>
          {settings?.resources?.some((resource) => resource.isActive) && (
            <label className="admin-field">
              Room / resource
              <select name="resourceId" value={slot.resourceId} onChange={updateSlot} required>
                <option value="">Select resource</option>
                {settings.resources.filter((resource) => resource.isActive).map((resource) => (
                  <option key={resource.resourceId} value={resource.resourceId}>{resource.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="admin-field">
            Appointment date
            <input type="date" name="date" value={slot.date} onChange={updateSlot} required />
          </label>
          <label className="admin-field">
            Appointment time
            <input type="time" name="time" value={slot.time} onChange={updateSlot} required />
          </label>
          <div className="schedule-submit-group">
            <button
              type="button"
              className="sd-action schedule-secondary"
              onClick={addAlternative}
              disabled={
                saving ||
                !selected ||
                !slot.date ||
                !slot.time ||
                !slot.dentistId ||
                availabilityLoading ||
                currentAvailability?.available !== true ||
                alternatives.length >= 5
              }
            >
              <Plus size={16} /> Add alternative
            </button>
            <button type="submit" className="sd-action schedule-submit" disabled={saving || !canConfirm}>
              {saving ? "Saving..." : "Confirm Appointment"}
            </button>
            <button
              type="button"
              className="sd-action schedule-secondary"
              onClick={sendAlternativeSlots}
              disabled={saving || !selected || alternatives.length === 0}
            >
              {saving ? "Saving..." : "Send Alternative Slots"}
            </button>
          </div>
        </form>

        {selectedDentist && (
          <div className="schedule-dentist-availability">
            <strong>{selectedDentist.name} schedule</strong>
            <span>
              {selectedDentist.workingDays?.length
                ? selectedDentist.workingDays.map((day) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day.dayOfWeek]} ${day.startTime}–${day.endTime}`).join(" · ")
                : "Uses clinic working hours"}
            </span>
            {availabilityLoading && <span role="status">Checking selected slot availability...</span>}
            {currentAvailability && (
              <span className={currentAvailability.available ? "schedule-available" : "schedule-unavailable"} role="status">
                {currentAvailability.available
                  ? `Slot available · ${currentAvailability.durationMinutes} minutes`
                  : currentAvailability.message}
              </span>
            )}
          </div>
        )}

        {alternatives.length > 0 && (
          <div className="schedule-alternatives">
            <h3>Alternatives to send</h3>
            {alternatives.map((alternative) => (
              <div
                className={`schedule-alternative${alternative.isAvailable === false ? " schedule-alternative-conflict" : ""}`}
                key={slotKey(alternative)}
              >
                <div>
                  <span>{alternative.date} at {alternative.time} · {dentists.find((dentist) => dentist._id === alternative.dentistId)?.name}</span>
                  {alternative.isAvailable === false && (
                    <small className="schedule-alternative-error" role="alert">
                      {alternative.availabilityMessage || "This slot is no longer available."}
                    </small>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Remove alternative"
                  disabled={saving}
                  onClick={() => setAlternatives((items) => items.filter((item) => slotKey(item) !== slotKey(alternative)))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        {message && <p className="schedule-message" role="status">{message}</p>}
        {error && <p className="schedule-message schedule-error" role="alert">{error}</p>}

        {createdLinks.map((item) => (
          <div className="schedule-link-row" key={item.proposalId}>
            <div>
              <strong>{item.date} at {item.time}</strong>
              <input aria-label="Customer response link" readOnly value={item.responseUrl} onFocus={(event) => event.target.select()} />
            </div>
            <button type="button" className="sd-action" onClick={() => copyLink(item.responseUrl)}>
              <Clipboard size={16} /> Copy secure response link
            </button>
            <small>Expires {new Date(item.expiresAt).toLocaleString()}</small>
          </div>
        ))}
      </section>

      {awaiting.length > 0 && (
        <section className="sd-panel admin-panel">
          <h2>Awaiting Customer Confirmation</h2>
          {awaiting.map((appointment) => (
            <div className="schedule-response" key={appointment._id}>
              <button type="button" className="schedule-appointment-link" onClick={() => onSelectAppointment(appointment._id)}>
                {appointment.referenceId} — {appointment.patientName}
              </button>
              <p>Requested: {appointment.requestedDate} at {appointment.requestedTime}</p>
              {appointment.proposals?.filter((proposal) => proposal.responseStatus === "offered").map((proposal) => (
                <div className="schedule-proposal-row" key={proposal.proposalId}>
                  <span>{proposal.date} at {proposal.time} · expires {new Date(proposal.expiresAt).toLocaleString()}</span>
                  <div className="schedule-proposal-actions">
                    <button type="button" className="sd-action schedule-secondary" disabled={new Date(proposal.expiresAt) <= new Date()} onClick={() => issueResponseLink(appointment, proposal)}>
                      Get response link
                    </button>
                    <button type="button" className="sd-action" disabled={saving || new Date(proposal.expiresAt) <= new Date()} onClick={() => recordAcceptance(appointment, proposal)}>
                      Record staff-assisted acceptance
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      <section className="sd-panel admin-panel schedule-calendar">
        <div className="sd-panel-heading"><h2>Confirmed Schedule</h2></div>
        <div className="schedule-calender">
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, classicThemePlugin]}
            timeZone={settings?.timezone || "local"}
            initialView="timeGridWeek"
            headerToolbar={{ start: "prev,next today", center: "title", end: "dayGridMonth,timeGridWeek,timeGridDay" }}
            events={events}
            eventClick={(info) => onSelectAppointment(info.event.id)}
            slotMinTime={`${slotMinTime}:00`}
            slotMaxTime={`${slotMaxTime}:00`}
            slotDuration={slotDuration}
            allDaySlot={false}
            nowIndicator
            height="auto"
          />
        </div>
      </section>
    </div>
  );
}

export default Scheduling;
