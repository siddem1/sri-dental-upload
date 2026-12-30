import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle, Clock3, Home } from "lucide-react";
import "./AppointmentResponse.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5001/api"
).replace(/\/+$/, "");

function AppointmentResponse() {
  const { token } = useParams();
  const [proposal, setProposal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/appointments/customer-response/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "This response link is not available.");
        if (active) setProposal(data.proposal);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function respond(decision) {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/appointments/customer-response/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to record your response.");
      setProposal(null);
      setMessage(data.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="customer-response-page">
      <article className="customer-response-card">
        <div className="customer-response-icon">
          {message ? <CheckCircle size={32} /> : <Clock3 size={32} />}
        </div>
        <p className="customer-response-label">SRI DENTAL CLINIC</p>
        <h1>Appointment response</h1>
        {loading && <p role="status">Checking your secure response link...</p>}
        {!loading && error && <p className="customer-response-error" role="alert">{error}</p>}
        {proposal && (
          <>
            <p>The clinic has proposed this alternative slot:</p>
            <dl className="customer-response-details">
              <div><dt>Reference</dt><dd>{proposal.referenceId}</dd></div>
              <div><dt>Originally requested date</dt><dd>{proposal.requestedDate || "Not recorded"}</dd></div>
              <div><dt>Originally requested time</dt><dd>{proposal.requestedTime || "Not recorded"}</dd></div>
              <div><dt>Proposed date</dt><dd>{proposal.date}</dd></div>
              <div><dt>Proposed time</dt><dd>{proposal.time}</dd></div>
              <div><dt>Dentist</dt><dd>{proposal.dentistName}</dd></div>
              <div><dt>Appointment duration</dt><dd>{proposal.durationMinutes} minutes</dd></div>
            </dl>
            <p className="customer-response-expiry">
              Please respond before {new Date(proposal.expiresAt).toLocaleString()}.
              Accepting will recheck availability before confirmation.
            </p>
            <div className="customer-response-actions">
              <button type="button" disabled={submitting} onClick={() => respond("accept")}>
                {submitting ? "Recording..." : "Accept Appointment"}
              </button>
              <button type="button" className="customer-response-decline" disabled={submitting} onClick={() => respond("decline")}>
                Decline and Request Another Time
              </button>
            </div>
          </>
        )}
        {message && <p className="customer-response-success" role="status">{message}</p>}
        <Link to="/" className="customer-response-home"><Home size={17} /> Return to Sri Dental</Link>
      </article>
    </section>
  );
}

export default AppointmentResponse;
