import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle, Home, Star } from "lucide-react";
import "./CustomerFeedback.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5001/api"
).replace(/\/+$/, "");

function CustomerFeedback() {
  const { token } = useParams();
  const [state, setState] = useState("loading");
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comments, setComments] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setState("loading");
    setError("");
    fetch(`${API_BASE_URL}/feedback/customer/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          if (active) {
            setState(response.status === 410 ? "expired" : "invalid");
            setError(data.message || "This feedback link is unavailable.");
          }
          return;
        }
        if (active) setState(data.state === "submitted" ? "submitted" : "ready");
      })
      .catch(() => {
        if (active) {
          setState("error");
          setError("We could not load this feedback form. Please try again later.");
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function submitFeedback(event) {
    event.preventDefault();
    if (submitting || rating < 1 || rating > 5) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/feedback/customer/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rating, comments }),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setState("submitted");
          setError("");
          return;
        }
        else if (response.status === 410 || response.status === 404) {
          setState(response.status === 410 ? "expired" : "invalid");
        }
        throw new Error(data.message || "Unable to submit your feedback.");
      }
      setState("submitted");
    } catch (requestError) {
      setError(requestError.message || "Unable to submit your feedback.");
    } finally {
      setSubmitting(false);
    }
  }

  const unavailable = ["invalid", "expired", "error"].includes(state);

  return (
    <section className="customer-feedback-page">
      <article className="customer-feedback-card">
        <div className="customer-feedback-brand">
          <span className="customer-feedback-brand-icon"><Star size={19} /></span>
          <span>SRI DENTAL <small>CLINIC</small></span>
        </div>
        <div className="customer-feedback-mark" aria-hidden="true">
          {state === "submitted" ? <CheckCircle size={30} /> : <Star size={28} />}
        </div>
        <p className="customer-feedback-eyebrow">YOUR EXPERIENCE MATTERS</p>
        <h1>{state === "submitted" ? "Thank you for your feedback" : "How was your visit?"}</h1>

        {state === "loading" && <p className="customer-feedback-status" role="status">Checking your secure feedback link...</p>}
        {state === "error" && <p className="customer-feedback-error" role="alert">{error}</p>}
        {state === "invalid" && (
          <div className="customer-feedback-unavailable" role="alert">
            <strong>This link is not available</strong>
            <p>{error}</p>
          </div>
        )}
        {state === "expired" && (
          <div className="customer-feedback-unavailable" role="alert">
            <strong>This feedback link has expired</strong>
            <p>{error}</p>
          </div>
        )}
        {state === "submitted" && (
          <p className="customer-feedback-success" role="status">
            We appreciate you taking a moment to share your experience with Sri Dental.
          </p>
        )}

        {state === "ready" && (
          <form className="customer-feedback-form" onSubmit={submitFeedback}>
            <p className="customer-feedback-prompt">Please rate your experience at Sri Dental.</p>
            <div className="customer-feedback-stars" role="radiogroup" aria-label="Rate your experience from 1 to 5 stars">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                  className={value <= (hoverRating || rating) ? "is-selected" : ""}
                  onMouseEnter={() => setHoverRating(value)}
                  onMouseLeave={() => setHoverRating(0)}
                  onFocus={() => setHoverRating(value)}
                  onBlur={() => setHoverRating(0)}
                  onClick={() => setRating(value)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                      event.preventDefault();
                      setRating(Math.min(5, (rating || value) + 1));
                    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                      event.preventDefault();
                      setRating(Math.max(1, (rating || value) - 1));
                    }
                  }}
                >
                  <Star size={34} fill="currentColor" />
                </button>
              ))}
            </div>
            <p className="customer-feedback-rating-label" aria-live="polite">
              {rating ? `${rating} out of 5 stars` : "Select a star rating"}
            </p>
            <label htmlFor="customer-feedback-comments">
              Comments <span>Optional</span>
            </label>
            <textarea
              id="customer-feedback-comments"
              maxLength={1000}
              rows={5}
              value={comments}
              onChange={(event) => setComments(event.target.value)}
              placeholder="Share anything about your experience..."
            />
            <div className="customer-feedback-counter" aria-live="polite">
              {comments.length} / 1000
            </div>
            {error && <p className="customer-feedback-error" role="alert">{error}</p>}
            <button type="submit" className="customer-feedback-submit" disabled={submitting || rating === 0}>
              {submitting ? "Submitting..." : "Submit feedback"}
            </button>
          </form>
        )}

        {unavailable && <Link to="/" className="customer-feedback-home"><Home size={17} /> Return to Sri Dental</Link>}
        {state === "submitted" && <Link to="/" className="customer-feedback-home"><Home size={17} /> Return to Sri Dental</Link>}
      </article>
    </section>
  );
}

export default CustomerFeedback;
