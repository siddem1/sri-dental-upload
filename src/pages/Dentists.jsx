import { Link } from "react-router-dom";
import { CalendarDays, ShieldCheck, UserRound } from "lucide-react";
import "./PublicPages.css";

const steps = [
  {
    icon: CalendarDays,
    title: "Share your needs",
    description: "Choose a service and preferred time in the appointment request.",
  },
  {
    icon: ShieldCheck,
    title: "Availability is reviewed",
    description: "The clinic team reviews the request before confirming a visit.",
  },
  {
    icon: UserRound,
    title: "Meet your care team",
    description: "Your assigned dentist is confirmed with your appointment details.",
  },
];

function Dentists() {
  return (
    <>
      <section className="public-page-banner">
        <div className="container">
          <span className="section-label">YOUR DENTAL TEAM</span>
          <h1>Care starts with a conversation.</h1>
          <p>
            Tell us what you are looking for and the clinic team will review
            availability for your requested visit.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container dentist-profile-notice">
          <div className="dentist-avatar"><UserRound size={32} /></div>
          <span className="section-label">DENTIST PROFILES</span>
          <h2>Meet the dentist assigned to your visit.</h2>
          <p>
            Dentist names, qualifications and biographies are not yet published
            on this website. The clinic confirms the assigned dentist when it
            reviews and confirms an appointment.
          </p>
          <Link to="/book-appointment" className="btn-primary">
            <CalendarDays size={18} />
            Request an appointment
          </Link>
        </div>
      </section>

      <section className="section public-soft-section">
        <div className="container">
          <div className="section-heading">
            <span className="section-label">WHAT TO EXPECT</span>
            <h2>A clear path to your visit</h2>
          </div>
          <div className="dentists-grid">
            {steps.map(({ icon: Icon, title, description }) => (
              <article className="public-card dentist-card" key={title}>
                <div className="dentist-avatar"><Icon size={28} /></div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

export default Dentists;
