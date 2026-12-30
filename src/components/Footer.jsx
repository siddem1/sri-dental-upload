import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

function Footer() {
    return (
        <footer className="footer">
            <div className="container footer-grid">
                <div>
                    <h2 className="footer-brand">
                        <Sparkles /> Sri Dental
                    </h2>
                    <p>
                        Thoughtful dental care, with a clear and convenient way to request an appointment.
                    </p>
                </div>
                <div>
                    <h3>Quick Links</h3>
                    <Link to="/">Home</Link>
                    <Link to="/about">About Us</Link>
                    <Link to="/services">Services</Link>
                    <Link to="/dentists">Dentists</Link>

                </div>
                <div>
                    <h3>Patient Support</h3>
                    <Link to="/book-appointment">Book Appointment</Link>
                    <Link to="/contact">Contact Us</Link>
                    <Link to="/privacy">Privacy Notice</Link>
                </div>
                <div>
                    <h3>Clinic Information</h3>
                    <p>Request an appointment online and the clinic team will follow up to review availability.</p>
                </div>
                </div>
                <div className="container footer-bottom">
                 © {new Date().getFullYear()} Sri Dental.
                 All rights reserved.
                </div>

        </footer>
    );
}
export default Footer;