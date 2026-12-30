import { CalendarDays } from "lucide-react";
import { Link } from "react-router-dom";
import ServiceExplorer from "../components/ServiceExplorer.jsx";
import { services } from "../data/services.js";
import "./PublicPages.css";

function Services() {
  return (
    <>
      <section className="public-page-banner">
        <div className="container">
          <span className="section-label">OUR SERVICES</span>
          <h1>Care for every smile</h1>
          <p>
            Browse the appointment types available to request. Your dental team
            can discuss your needs and confirm the right next step.
          </p>
        </div>
      </section>

      <ServiceExplorer
        items={services}
        sectionClassName="section"
        sectionLabel="EXPLORE CARE"
        heading="Find a place to begin"
        description="Select a service to learn more or start an appointment request. The clinic confirms all appointments after reviewing availability."
      />

      <section className="section">
        <div className="container cta-section">
          <h2>Not sure where to start?</h2>
          <p>Request a general checkup and share any questions with the clinic team.</p>
          <Link to="/book-appointment?service=General%20Checkup" className="btn-primary">
            <CalendarDays size={18} />
            Request a checkup
          </Link>
        </div>
      </section>
    </>
  );
}

export default Services;
