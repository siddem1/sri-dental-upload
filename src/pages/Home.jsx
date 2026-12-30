import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Heart,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react";
import ServiceExplorer from "../components/ServiceExplorer.jsx";
import { services } from "../data/services.js";

const heroSlides = [
  {
    image: "/dental-team-candidate.jpg",
    alt: "Bright, modern dental treatment room",
    title: "A thoughtful visit,",
    emphasis: "from the start.",
    description:
      "Dental care should feel considered and straightforward. Tell us what you need, choose a preferred time, and the Sri Dental team will review your appointment request.",
    caption: "A clear first step",
    note: "Request a time that works for you",
  },
  {
    image: "/dental-patient-candidate.jpg",
    alt: "A patient receiving a dental examination",
    title: "Care that starts",
    emphasis: "with listening.",
    description:
      "Share what matters to you, choose a preferred time, and the Sri Dental team will review your appointment request with care.",
    caption: "Personal attention",
    note: "Share what you need in your request",
  },
  {
    image: "/dental-photo-candidate-a.jpg",
    alt: "Close-up of a clear dental aligner",
    title: "Small steps,",
    emphasis: "healthier smiles.",
    description:
      "Choose a preferred time and take a clear next step toward a healthier smile. The clinic team will review your appointment request.",
    caption: "Care made clearer",
    note: "The clinic team will review your request",
  },
];

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Home() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [previousSlide, setPreviousSlide] = useState(null);
  const [isPaused, setIsPaused] = useState(prefersReducedMotion);
  const [isHovering, setIsHovering] = useState(false);
  const [controlsFocused, setControlsFocused] = useState(false);
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );
  const [autoplayReset, setAutoplayReset] = useState(0);
  const slide = heroSlides[activeSlide];

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleMotionPreference = (event) => {
      if (event.matches) setIsPaused(true);
    };

    mediaQuery.addEventListener("change", handleMotionPreference);
    return () => mediaQuery.removeEventListener("change", handleMotionPreference);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      setPageVisible(document.visibilityState === "visible");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (isPaused || isHovering || controlsFocused || !pageVisible) return undefined;

    const intervalId = window.setInterval(() => {
      setPreviousSlide(activeSlide);
      setActiveSlide((current) => (current + 1) % heroSlides.length);
    }, 4000);

    return () => window.clearInterval(intervalId);
  }, [activeSlide, autoplayReset, controlsFocused, isHovering, isPaused, pageVisible]);

  useEffect(() => {
    if (previousSlide === null) return undefined;

    const timeoutId = window.setTimeout(() => setPreviousSlide(null), 800);
    return () => window.clearTimeout(timeoutId);
  }, [previousSlide]);

  const selectSlide = (index) => {
    setAutoplayReset((current) => current + 1);
    if (index === activeSlide) return;

    setPreviousSlide(activeSlide);
    setActiveSlide(index);
  };

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-content">
            <span className="eyebrow"><Heart size={15} /> A WARMER DENTAL EXPERIENCE</span>
            <div className="hero-slide-copy" key={activeSlide}>
              <h1>
                {slide.title}
                <br />
                <span>{slide.emphasis}</span>
              </h1>
              <p>{slide.description}</p>
            </div>
            <div className="hero-actions">
              <Link to="/book-appointment" className="btn-primary">
                <CalendarDays size={18} />
                Request an appointment
                <ArrowRight size={17} />
              </Link>
              <Link to="/services" className="btn-outline">Explore services</Link>
            </div>
            <div className="hero-features" aria-label="Appointment information">
              <span><Check size={17} /> Your preferred time</span>
              <span><ShieldCheck size={17} /> Reviewed by the clinic</span>
            </div>
          </div>

          <div
            className="hero-visual"
            role="region"
            aria-label="Featured care stories"
            onMouseEnter={() => setIsHovering(true)}
            onMouseLeave={() => setIsHovering(false)}
            onFocusCapture={() => setControlsFocused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setControlsFocused(false);
              }
            }}
          >
            {previousSlide !== null && (
              <img
                key={heroSlides[previousSlide].image}
                className="hero-image hero-image--outgoing"
                src={heroSlides[previousSlide].image}
                alt=""
                aria-hidden="true"
              />
            )}
            <img
              key={slide.image}
              className={`hero-image${previousSlide !== null ? " hero-image--incoming" : ""}`}
              src={slide.image}
              alt={slide.alt}
            />
            <div className="hero-carousel-controls" aria-label="Carousel controls">
              {heroSlides.map((item, index) => (
                <button
                  type="button"
                  key={item.image}
                  aria-label={`Show slide ${index + 1} of ${heroSlides.length}`}
                  aria-pressed={activeSlide === index}
                  onClick={() => selectSlide(index)}
                />
              ))}
              <button
                className="hero-carousel-toggle"
                type="button"
                aria-label={isPaused ? "Play slideshow" : "Pause slideshow"}
                title={isPaused ? "Play slideshow" : "Pause slideshow"}
                onClick={() => setIsPaused((current) => !current)}
              >
                {isPaused ? <Play size={15} /> : <Pause size={15} />}
              </button>
            </div>
            <div className="hero-photo-caption" aria-live="polite">
              <div className="hero-photo-caption-icon"><Clock3 size={21} /></div>
              <div className="hero-caption-copy" key={activeSlide}>
                <strong>{slide.caption}</strong>
                <p>{slide.note}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ServiceExplorer
        items={services.slice(0, 4)}
        moreLink
        description="A selection of appointment types available to request. The clinic will confirm the appropriate care and availability."
      />

      <section className="section process-section">
        <div className="container">
          <div className="section-heading">
            <span className="section-label">A SIMPLE NEXT STEP</span>
            <h2>From request to appointment</h2>
            <p>Your appointment is confirmed after the clinic reviews availability.</p>
          </div>
          <div className="process-grid">
            {[
              ["01", "Tell us what you need", "Choose a service and share a preferred date and time."],
              ["02", "The clinic reviews it", "The team checks your request against current availability."],
              ["03", "Receive confirmation", "The clinic will follow up with confirmed appointment details."],
            ].map(([number, title, description]) => (
              <article className="process-card" key={number}>
                <span>{number}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container cta-section">
          <h2>Make room for your smile.</h2>
          <p>Send an appointment request when you are ready. The clinic team will review and confirm availability.</p>
          <Link to="/book-appointment" className="btn-primary">
            <CalendarDays size={18} /> Request an appointment
          </Link>
        </div>
      </section>
    </>
  );
}

export default Home;
