
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { CalendarDays, Menu, X, Sparkles } from "lucide-react";

function Navbar() {
  const [isOpen, setIsOpen] = useState(false);

  const links = [
    { name: "Home", path: "/" },
    { name: "About", path: "/about" },
    { name: "Services", path: "/services" },
    { name: "Dentists", path: "/dentists" },
    { name: "Contact", path: "/contact" },
  ];

  return (
    <header className="navbar">
      <div className="container nav-container">
        <Link
          to="/"
          className="brand"
          onClick={() => setIsOpen(false)}
        >
          <div className="brand-icon">
            <Sparkles size={22} />
          </div>

          <div>
            <h2>Sri Dental</h2>
            <span>CARE • COMFORT • CONFIDENCE</span>
          </div>
        </Link>

        <button
          type="button"
          className="mobile-toggle"
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Toggle navigation"
          aria-expanded={isOpen}
          aria-controls="primary-navigation"
        >
          {isOpen ? <X /> : <Menu />}
        </button>

        <nav
          id="primary-navigation"
          className={`nav-links ${isOpen ? "open" : ""}`}
          aria-label="Main navigation"
        >
          {links.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.path === "/"}
              onClick={() => setIsOpen(false)}
            >
              {link.name}
            </NavLink>
          ))}

          <Link
            to="/book-appointment"
            className="btn-primary"
            onClick={() => setIsOpen(false)}
          >
            <CalendarDays size={18} />
            Book Appointment
          </Link>
        </nav>
      </div>
    </header>
  );
}

export default Navbar;
