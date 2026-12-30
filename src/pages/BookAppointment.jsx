import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays, Info, ArrowRight } from "lucide-react";
import { services as serviceOptions } from "../data/services.js";
import "./BookAppointment.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5001/api"
).replace(/\/+$/, "");

function today(timeZone = "Asia/Kolkata") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function BookAppointment() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const selectedService = searchParams.get("service");

  const initialService = serviceOptions.some(({ name }) => name === selectedService)
    ? selectedService
    : "";

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    service: initialService,
    date: "",
    time: "",
    notes: "",
    privacyConsent: false,
    whatsappConsent: false
  });
  const [clinicSettings, setClinicSettings] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/clinic-settings/public`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load clinic hours.");
        if (active) setClinicSettings(data.settings);
      })
      .catch((error) => {
        if (active) setSubmitError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const timeSlots = useMemo(() => {
    if (!clinicSettings || !form.date) return [];
    const [year, month, day] = form.date.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const hours = clinicSettings.workingHours.find(
      (item) => item.dayOfWeek === weekday && item.isOpen
    );
    if (!hours || clinicSettings.holidays.includes(form.date)) return [];
    const duration =
      clinicSettings.serviceDurations.find((item) => item.service === form.service)
        ?.durationMinutes || clinicSettings.defaultAppointmentDurationMinutes;
    if (!duration) return [];

    const start = Number(hours.startTime.slice(0, 2)) * 60 + Number(hours.startTime.slice(3));
    const end = Number(hours.endTime.slice(0, 2)) * 60 + Number(hours.endTime.slice(3));
    const slots = [];
    for (let minutes = start; minutes + duration <= end; minutes += duration) {
      slots.push(
        `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
      );
    }
    return slots;
  }, [clinicSettings, form.date, form.service]);

  function handleChange(e) {
    const { name, value, checked, type } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");

    if (form.date < today(clinicSettings?.timezone)) {
      setSubmitError("Please select a future date.");
      return;
    }
    if (!timeSlots.includes(form.time)) {
      setSubmitError("Choose a preferred time during the clinic's configured working hours.");
      return;
    }

    try {
      setLoading(true);
      const response = await fetch(
        `${API_BASE_URL}/appointments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            patientName: form.name,
            phone: form.phone,
            email: form.email,
            treatment: form.service,
            requestedDate: form.date,
            requestedTime: form.time,
            message: form.notes,
            privacyConsent: form.privacyConsent,
            whatsappConsent: form.whatsappConsent
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to book appointment");
      }

      navigate("/appointment-success", {
        state: {
          appointmentId: data.appointmentId,
          referenceId: data.referenceId,
          status: data.status
        }
      });
    } catch (error) {
      setSubmitError(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="section booking-section">
      <div className="container">

        <div className="section-heading">
          <span className="section-label">APPOINTMENTS</span>
          <h2>Make time for your care.</h2>
          <p>Choose your preferred service, date and time to send a request.</p>
        </div>

        <div className="booking-layout">

          <form
            className="booking-form"
            onSubmit={handleSubmit}
          >
            <h2>Appointment Details</h2>

            <div className="booking-notice">
              <Info size={20} />
              <p>
                Submitting this form does not confirm your
                appointment. Our clinic team will review it.
              </p>
            </div>

            <div className="form-grid">

              <div className="form-group">
                <label htmlFor="name">Full Name *</label>
                <input
                  id="name"
                  type="text"
                  name="name"
                  placeholder="Enter full name"
                  value={form.name}
                  onChange={handleChange}
                  minLength={2}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="phone">
                  WhatsApp / Mobile Number *
                </label>
                <input
                  id="phone"
                  type="tel"
                  name="phone"
                  placeholder="+919876543210"
                  value={form.phone}
                  onChange={handleChange}
                  pattern="[+][1-9][0-9]{7,14}"
                  title="Include country code, without spaces"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="email">Email (Optional)</label>
                <input
                  id="email"
                  type="email"
                  name="email"
                  placeholder="Enter email"
                  value={form.email}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label htmlFor="service">Dental Service *</label>
                <select
                  id="service"
                  name="service"
                  value={form.service}
                  onChange={handleChange}
                  required
                >
                  <option value="">Select a service</option>

                  {serviceOptions.map(({ name }) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="date">Preferred Date *</label>
                <input
                  id="date"
                  type="date"
                  name="date"
                  min={today(clinicSettings?.timezone)}
                  value={form.date}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="time">Preferred Time *</label>
                <select
                  id="time"
                  name="time"
                  value={form.time}
                  onChange={handleChange}
                  disabled={!form.date || !clinicSettings || timeSlots.length === 0}
                  required
                >
                  <option value="">Select time</option>
                  {timeSlots.map((time) => (
                    <option key={time} value={time}>{time}</option>
                  ))}
                </select>
              </div>

            </div>

            {form.date && timeSlots.length === 0 && (
              <p className="booking-form-message" role="status">
                The clinic is closed on this date. Choose another date.
              </p>
            )}

            <div className="form-group">
              <label htmlFor="notes">
                Additional Notes (Optional)
              </label>
              <textarea
                id="notes"
                name="notes"
                rows="4"
                maxLength={500}
                placeholder="Avoid sensitive medical information."
                value={form.notes}
                onChange={handleChange}
              />
            </div>

            <label className="consent-group">
              <input
                type="checkbox"
                name="privacyConsent"
                checked={form.privacyConsent}
                onChange={handleChange}
                required
              />

              <span>
                I acknowledge the{" "}
                <Link
                  to="/privacy"
                  target="_blank"
                  rel="noopener"
                >
                  Privacy Notice
                </Link> and consent to Sri Dental processing my appointment request.
              </span>
            </label>

            <label className="consent-group">
              <input
                type="checkbox"
                name="whatsappConsent"
                checked={form.whatsappConsent}
                onChange={handleChange}
              />
              <span>
                I optionally consent to appointment-related WhatsApp communication.
                This is not required to submit a request.
              </span>
            </label>

            {submitError && (
              <p className="booking-form-message booking-form-error" role="alert">
                {submitError}
              </p>
            )}

            <button type="submit" className="btn-primary booking-btn" disabled={loading}>
              {loading ? "Submitting request..." : "Request Appointment"}
              {!loading && <ArrowRight size={18} />}
            </button>

          </form>

          <aside className="booking-sidebar">
            <div className="service-icon">
              <CalendarDays size={28} />
            </div>

            <h2>What Happens Next?</h2>

            <div className="booking-step">
              <span>1</span>
              <div>
                <h3>Submit Request</h3>
                <p>Choose your preferred appointment details.</p>
              </div>
            </div>

            <div className="booking-step">
              <span>2</span>
              <div>
                <h3>Clinic Review</h3>
                <p>Our team will check dentist availability.</p>
              </div>
            </div>

            <div className="booking-step">
              <span>3</span>
              <div>
                <h3>Confirmation</h3>
                <p>Receive your final confirmed appointment details.</p>
              </div>
            </div>

            <div className="sidebar-note">
              You will receive a reference ID after submission. The clinic will confirm the appointment separately.
            </div>
          </aside>

        </div>
      </div>
    </section>
  );
}

export default BookAppointment;
