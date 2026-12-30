import { Link, useLocation } from "react-router-dom";
import { CheckCircle, Home, CalendarDays } from "lucide-react";
import "./BookAppointment.css";

function AppointmentSuccess() {
    const { state } = useLocation();

    return (
        <section className="section success-section">
            <div className="container">
                <div className="success-card">
                    <CheckCircle
                    size={75}
                    className="success-check"
                    />
                    {state?.referenceId ? (
                    <>
                    <h2>Appointment Request Submitted!</h2>
                    <p>
                        Thank you for choosing Sri Dental. Your request is waiting for clinic review.
                    </p>
                    <div className="reference-box">
                        <span>Appointment Reference ID </span>
                        <h2>{state.referenceId}</h2>
                    </div>
                    <span className="pending-status">
                        Pending Admin Review
                    </span>
                    <p>
                        Your Appointment is Not Confirmed Yet.
                        The clinic will contact you after reviewing availability.
                    </p>
                    </>
                    ) : (
                        <>
                        <h2>No Active Appointment Request</h2>
                        <p>Please submit an appointment request first.</p>
                        </>
                    )}
                    <div className="success-actions">
                        <Link to="/" className="btn-primary">
                        <Home size={18} />
                        Back to Home
                        </Link>

                        <Link
                        to="/book-appointment"
                        className="btn-outline"
                        >
                            <CalendarDays size={18} />
                            New Request
                        </Link>
                    </div>
                </div>
            </div>
        </section>
    );
}
export default AppointmentSuccess;