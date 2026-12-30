import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Clock, Mail, MapPin } from "lucide-react";
import "./PublicPages.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5001/api"
).replace(/\/+$/, "");

const weekDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Contact() {
  const [clinicSettings, setClinicSettings] = useState(null);
  const [hoursLoading, setHoursLoading] = useState(true);
  const [hoursError, setHoursError] = useState(false);

  useEffect(() => {
    let active = true;

    fetch(`${API_BASE_URL}/clinic-settings/public`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error("Clinic hours are unavailable.");
        if (active) setClinicSettings(data.settings);
      })
      .catch(() => {
        if (active) setHoursError(true);
      })
      .finally(() => {
        if (active) setHoursLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const workingHours = [...(clinicSettings?.workingHours || [])]
    .sort((left, right) => left.dayOfWeek - right.dayOfWeek);

  return (
    <>
      <section className="public-page-banner">
        <div className="container">
          <span className="section-label">CONTACT SRI DENTAL</span>
          <h1>We’re here for your next step.</h1>
          <p>Request a visit online and the clinic team will review your preferred time.</p>
        </div>
      </section>

      <section className="section">
        <div className="container contact-grid">
          <article className="public-card">
            <div className="service-icon"><MapPin size={24} /></div>
            <h3>Clinic location</h3>
            <p>The clinic address is not currently published on this website. The team can share visit details when confirming your appointment.</p>
          </article>
          <article className="public-card">
            <div className="service-icon"><Mail size={24} /></div>
            <h3>Appointment support</h3>
            <p>Submit an appointment request online. The clinic will follow up after reviewing availability.</p>
            <Link to="/book-appointment" className="service-link">
              Request an appointment <CalendarDays size={16} />
            </Link>
          </article>
        </div>

        <div className="container contact-hours">
          <h2><Clock size={22} /> Clinic hours</h2>
          {hoursLoading && <p role="status">Loading current clinic hours…</p>}
          {!hoursLoading && hoursError && (
            <p className="clinic-settings-error" role="status">
              Clinic hours could not be loaded right now. You can still send an appointment request.
            </p>
          )}
          {!hoursLoading && !hoursError && workingHours.length === 0 && (
            <p>Working hours are not currently available online.</p>
          )}
          {!hoursLoading && !hoursError && workingHours.length > 0 && (
            <>
              <dl className="contact-hours-list">
                {workingHours.map((item) => (
                  <div key={item.dayOfWeek}>
                    <dt>{weekDays[item.dayOfWeek] || "Day"}</dt>
                    <dd>{item.isOpen ? `${item.startTime} – ${item.endTime}` : "Closed"}</dd>
                  </div>
                ))}
              </dl>
              {clinicSettings?.timezone && <p className="contact-timezone">Times shown in {clinicSettings.timezone}.</p>}
            </>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container cta-section">
          <h2>Plan your visit</h2>
          <p>Choose a service and preferred time. Your request is not confirmed until the clinic reviews it.</p>
          <Link to="/book-appointment" className="btn-primary">
            <CalendarDays size={18} />
            Request an appointment
          </Link>
        </div>
      </section>
    </>
  );
}

export default Contact;
