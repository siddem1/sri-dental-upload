
import { Link } from "react-router-dom";
import { HeartPulse, ShieldCheck, CalendarDays, Smile } from "lucide-react";
import "./PublicPages.css";

function About() {
  const values = [
    {
      icon: HeartPulse,
      title: "Patient-First Care",
      description: "A comfortable and considerate dental care experience."
    },
    {
      icon: ShieldCheck,
      title: "Privacy and Care",
      description: "Respect for patient privacy and individual needs."
    },
    {
      icon: CalendarDays,
      title: "Convenient Appointments",
      description: "A simple appointment request and scheduling process."
    },
    {
      icon: Smile,
      title: "Healthy Smiles",
      description: "A focus on oral health and patient confidence."
    }
  ];

  return (
    <>
      <section className="public-page-banner">
        <div className="container">
          <span className="section-label">ABOUT US</span>
          <h1>A more considered kind of care.</h1>
          <p>
            A comfortable way to explore dental services and request your visit.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container about-grid">
         <img
           src="/dental-team-candidate.jpg"
           alt="Dental treatment room"
            className="about-image"
         />

          <div className="about-content">
            <span className="section-label">
              THE SRI DENTAL APPROACH
            </span>

            <h2>Care that begins with clarity.</h2>

            <p>
              Sri Dental makes it easier to share what kind of care you are
              looking for and request a preferred appointment time. The clinic
              team reviews each request before confirming a visit.
            </p>

            <p>
              From choosing a service to receiving a response, the goal is to
              make the next step feel clear. Your dentist can discuss suitable
              options during your consultation.
            </p>

            <Link
              to="/book-appointment"
              className="btn-primary"
            >
              <CalendarDays size={18} />
              Book Appointment
            </Link>
          </div>
        </div>
      </section>

      <section className="section public-soft-section">
        <div className="container">
          <div className="section-heading">
            <h2>What matters to us</h2>
            <p>Thoughtful communication at every step.</p>
          </div>

          <div className="values-grid">
            {values.map((value) => {
              const Icon = value.icon;

              return (
                <article
                  className="public-card"
                  key={value.title}
                >
                  <div className="service-icon">
                    <Icon size={28} />
                  </div>
                  <h3>{value.title}</h3>
                  <p>{value.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}

export default About;
