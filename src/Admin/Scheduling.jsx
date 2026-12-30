import { useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import { CalendarDays } from "lucide-react";

import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";

import "./Scheduling.css";


const dentists = [
  "Demo Dentist 1",
  "Demo Dentist 2",
  "Demo Dentist 3"
];

const rooms = ["Room 1", "Room 2", "Room 3"];

const timeSlots = Array.from(
  { length: 18 },
  (_, index) => {
    const minutes = 9 * 60 + index * 30;

    return (
      String(Math.floor(minutes / 60)).padStart(2, "0")
      + ":" +
      String(minutes % 60).padStart(2, "0")
    );
  }
);

function Scheduling({ appointments, setAppointments }) {
  const [appointmentId, setAppointmentId] = useState("");
  const [dentist, setDentist] = useState("");
  const [room, setRoom] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [message, setMessage] = useState("");

  const pending = appointments.filter(
    (a) =>
      a.status === "Pending Admin Review" ||
      a.status === "Reschedule Requested"
  );

  const awaiting = appointments.filter(
    (a) => a.status === "Awaiting Customer Confirmation"
  );

  const scheduled = appointments.filter(
    (a) =>
      ["Confirmed", "Checked In", "Completed",
       "Awaiting Customer Confirmation"].includes(a.status)
      && a.confirmedDate
      && a.confirmedTime
  );

  const events = scheduled.map((a) => ({
    id: a.id,
    title: `${a.name} - ${a.service}`,
    start: `${a.confirmedDate}T${a.confirmedTime}:00`,
    backgroundColor:
      a.status === "Completed"
        ? "#16a34a"
        : a.status === "Awaiting Customer Confirmation"
          ? "#d97706"
          : "#0f766e",
    borderColor: "transparent"
  }));

  function hasConflict(id, selectedDate, selectedTime,
                       selectedDentist, selectedRoom) {
    return scheduled.some(
      (a) =>
        a.id !== id &&
        a.confirmedDate === selectedDate &&
        a.confirmedTime === selectedTime &&
        (
          a.dentist === selectedDentist ||
          a.room === selectedRoom
        )
    );
  }

  function matchesPreference(appointment) {
    if (appointment.date !== date) {
      return false;
    }

    const hour = Number(time.split(":")[0]);

    if (appointment.time === "Morning") {
      return hour < 12;
    }

    if (appointment.time === "Afternoon") {
      return hour >= 12 && hour < 17;
    }

    if (appointment.time === "Evening") {
      return hour >= 17;
    }

    return appointment.time === time;
  }

  function handleSchedule(e) {
    e.preventDefault();

    const selected = pending.find(
      (a) => a.id === appointmentId
    );

    if (!selected) {
      setMessage("Please select a pending appointment.");
      return;
    }

    if (new Date(`${date}T${time}`) <= new Date()) {
      setMessage("Please select a future date and time.");
      return;
    }

    if (hasConflict(
      appointmentId, date, time, dentist, room
    )) {
      setMessage(
        "This dentist or room is already booked for this slot."
      );
      return;
    }

    const preferredSlot = matchesPreference(selected);

    const nextStatus = preferredSlot
      ? "Confirmed"
      : "Awaiting Customer Confirmation";

    setAppointments((previous) =>
      previous.map((a) =>
        a.id === appointmentId
          ? {
              ...a,
              dentist,
              room,
              confirmedDate: date,
              confirmedTime: time,
              status: nextStatus
            }
          : a
      )
    );

    setMessage(
      preferredSlot
        ? "Demo appointment confirmed successfully."
        : "Alternative slot proposed. Awaiting customer acceptance."
    );

    setAppointmentId("");
    setDentist("");
    setRoom("");
    setDate("");
    setTime("");
  }

  function handleResponse(appointment, accepted) {
    if (
      accepted &&
      hasConflict(
        appointment.id,
        appointment.confirmedDate,
        appointment.confirmedTime,
        appointment.dentist,
        appointment.room
      )
    ) {
      setMessage("Slot unavailable. Please propose another.");
      return;
    }

    setAppointments((previous) =>
      previous.map((a) =>
        a.id === appointment.id &&
        a.status === "Awaiting Customer Confirmation"
          ? accepted
            ? { ...a, status: "Confirmed" }
            : {
                ...a,
                status: "Reschedule Requested",
                confirmedDate: "",
                confirmedTime: "",
                dentist: "",
                room: ""
              }
          : a
      )
    );

    setMessage(
      accepted
        ? "Simulated customer acceptance recorded."
        : "Alternative declined. Please select another slot."
    );
  }

  return (
    <div className="sd-scheduling">

      <section className="sd-panel">
        <div className="schedule-heading">
          <CalendarDays size={25} />
          <h2>Appointment Scheduling</h2>
        </div>

        <p className="schedule-note">
          Demonstration only: 30-minute slots
          between 9 AM and 6 PM.
        </p>

        <form
          className="schedule-form"
          onSubmit={handleSchedule}
        >
          <label>
            Select Appointment
            <select
              value={appointmentId}
              onChange={(e) =>
                setAppointmentId(e.target.value)
              }
              required
            >
              <option value="">
                Select a pending request
              </option>

              {pending.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} - {a.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Assign Dentist
            <select
              value={dentist}
              onChange={(e) => setDentist(e.target.value)}
              required
            >
              <option value="">Select dentist</option>

              {dentists.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>

          <label>
            Assign Treatment Room
            <select
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              required
            >
              <option value="">Select room</option>

              {rooms.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>

          <label>
            Appointment Date
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>

          <label>
            Appointment Time
            <select
              value={time}
              onChange={(e) => setTime(e.target.value)}
              required
            >
              <option value="">Select time</option>

              {timeSlots.map((slot) => (
                <option key={slot}>{slot}</option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            className="sd-action schedule-submit"
          >
            Assign Appointment Slot
          </button>

        </form>

        {message && (
          <p className="schedule-message" role="status">
            {message}
          </p>
        )}
      </section>

      {awaiting.length > 0 && (
        <section className="sd-panel">

          <h2>Awaiting Customer Confirmation</h2>

          {awaiting.map((a) => (
            <div className="schedule-response" key={a.id}>

              <strong>{a.id} — {a.name}</strong>

              <p>
                Proposed slot: {a.confirmedDate} at{" "}
                {a.confirmedTime}
              </p>

              <div className="sd-detail-actions">
                <button
                  className="sd-action"
                  onClick={() => handleResponse(a, true)}
                >
                  Simulate Customer Acceptance
                </button>

                <button
                  className="sd-action"
                  onClick={() => handleResponse(a, false)}
                >
                  Simulate Decline
                </button>
              </div>

            </div>
          ))}

        </section>
      )}

      <section className="sd-panel schedule-calendar">
       
  npm run dev -- --force<FullCalendar
  plugins={[
    dayGridPlugin,
    timeGridPlugin,
    classicThemePlugin
  ]}
  initialView="timeGridWeek"
  headerToolbar={{
    start: "prev,next today",
    center: "title",
    end: "dayGridMonth,timeGridWeek,timeGridDay"
  }}
  events={events}
  slotMinTime="09:00:00"
  slotMaxTime="18:00:00"
  slotDuration="00:30:00"
  defaultTimedEventDuration="00:30:00"
  allDaySlot={false}
  nowIndicator={true}
  height="auto"
/>

      </section>

    </div>
  );
}

export default Scheduling;
