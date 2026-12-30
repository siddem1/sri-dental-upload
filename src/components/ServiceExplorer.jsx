import { useEffect, useRef, useState } from "react";
import { ArrowRight, CalendarDays, X } from "lucide-react";
import { Link } from "react-router-dom";
import { services } from "../data/services.js";

function ServiceExplorer({
  items = services,
  sectionClassName = "section services-section",
  sectionLabel = "OUR SERVICES",
  heading = "Care for every smile",
  description = "Explore the services available to request through Sri Dental.",
  moreLink = false,
}) {
  const [selectedService, setSelectedService] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!selectedService || !dialog) return undefined;

    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [selectedService]);

  function closeDialog() {
    if (dialogRef.current?.open) dialogRef.current.close();
    setSelectedService(null);
  }

  return (
    <section className={sectionClassName}>
      <div className="container">
        <div className="section-heading">
          <span className="section-label">{sectionLabel}</span>
          <h2>{heading}</h2>
          <p>{description}</p>
        </div>

        <div className="services-grid">
          {items.map((service) => {
            const Icon = service.icon;
            const bookingLink = `/book-appointment?service=${encodeURIComponent(service.name)}`;

            return (
              <article className="service-card" key={service.name}>
                <div className="service-icon"><Icon size={24} /></div>
                <h3>{service.name}</h3>
                <p>{service.description}</p>
                <div className="service-card-actions">
                  <button type="button" onClick={() => setSelectedService(service)}>
                    Details <ArrowRight size={15} />
                  </button>
                  <Link to={bookingLink}>
                    Request <CalendarDays size={15} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>

        {moreLink && (
          <div className="service-explorer-footer">
            <Link to="/services" className="btn-outline">
              Explore all services <ArrowRight size={17} />
            </Link>
          </div>
        )}
      </div>

      <dialog
        ref={dialogRef}
        className="service-dialog"
        aria-labelledby="service-dialog-title"
        onClose={() => setSelectedService(null)}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            closeDialog();
          }
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
      >
        {selectedService && (
          <div className="service-dialog-content">
            <button
              type="button"
              className="service-dialog-close"
              aria-label="Close service details"
              onClick={closeDialog}
            >
              <X size={20} />
            </button>
            <span className="section-label">SERVICE OVERVIEW</span>
            <h2 id="service-dialog-title">{selectedService.name}</h2>
            <p>{selectedService.description}</p>
            <p>
              A consultation helps the dental team understand your needs and
              explain appropriate options. Your appointment is confirmed by the
              clinic after reviewing availability.
            </p>
            <div className="service-dialog-actions">
              <Link
                className="btn-primary"
                to={`/book-appointment?service=${encodeURIComponent(selectedService.name)}`}
                onClick={closeDialog}
              >
                Request this service <ArrowRight size={17} />
              </Link>
              <button type="button" className="btn-outline" onClick={closeDialog}>
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}

export default ServiceExplorer;
