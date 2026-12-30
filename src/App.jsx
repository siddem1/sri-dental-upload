
import { useLayoutEffect } from "react";
import {
  Routes,
  Route,
  Link,
  useLocation
} from "react-router-dom";

import Navbar from "./components/Navbar.jsx";
import Footer from "./components/Footer.jsx";

import Home from "./pages/Home.jsx";
import About from "./pages/About.jsx";
import Services from "./pages/Services.jsx";
import Dentists from "./pages/Dentists.jsx";
import Contact from "./pages/Contact.jsx";
import BookAppointment from "./pages/BookAppointment.jsx";
import AppointmentSuccess from "./pages/AppointmentSuccess.jsx";
import AppointmentResponse from "./pages/AppointmentResponse.jsx";
import CustomerFeedback from "./pages/CustomerFeedback.jsx";
import Privacy from "./pages/Privacy.jsx";

import "./App.css";

function App() {
  const location = useLocation();

  useLayoutEffect(() => {
    if (location.hash) {
      let anchorId = location.hash.slice(1);
      try {
        anchorId = decodeURIComponent(anchorId);
      } catch {
        anchorId = "";
      }
      const anchor = anchorId && document.getElementById(anchorId);
      if (anchor) {
        anchor.scrollIntoView();
        return;
      }
    }

    window.scrollTo(0, 0);
  }, [location.key, location.hash]);

  return (
    <>
      <Navbar />

      <main>
        <Routes>
          <Route path="/" element={<Home />} />

          <Route path="/about" element={<About />} />

          <Route path="/services" element={<Services />} />

          <Route path="/dentists" element={<Dentists />} />

          <Route path="/contact" element={<Contact />} />

          <Route
            path="/book-appointment"
            element={<BookAppointment />}
          />

          <Route
            path="/appointment-success"
            element={<AppointmentSuccess />}
          />

          <Route
            path="/appointment-response/:token"
            element={<AppointmentResponse />}
          />

          <Route
            path="/feedback/:token"
            element={<CustomerFeedback />}
          />

          <Route path="/privacy" element={<Privacy />} />

          <Route
            path="*"
            element={
              <section className="section container">
                <h1>Page Not Found</h1>
                <p>The requested page does not exist.</p>

                <Link to="/" className="btn-primary">
                  Back to Home
                </Link>
              </section>
            }
          />
        </Routes>
      </main>

      <Footer />
    </>
  );
}

export default App;
