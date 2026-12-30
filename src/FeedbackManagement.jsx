import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  RefreshCw,
  Star,
  X,
} from "lucide-react";
import { apiRequest } from "./api.js";
import "./FeedbackManagement.css";

const PAGE_SIZE = 10;

function FeedbackManagement() {
  const [feedback, setFeedback] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [search, setSearch] = useState("");
  const [rating, setRating] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const requestSequence = useRef(0);

  const loadFeedback = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      page: String(page),
      limit: String(PAGE_SIZE),
    });
    if (search.trim()) params.set("search", search.trim());
    if (rating) params.set("rating", rating);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const [listResult, statsResult] = await Promise.all([
        apiRequest(`/feedback?${params.toString()}`),
        apiRequest("/feedback/stats"),
      ]);
      if (requestId !== requestSequence.current) return;
      setFeedback(listResult.feedback);
      setPagination(listResult.pagination);
      setStats(statsResult.stats);
    } catch (requestError) {
      if (requestId !== requestSequence.current) return;
      setError(requestError.message);
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [from, page, rating, refreshKey, search, to]);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  async function openDetails(id) {
    setSelected(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const result = await apiRequest(`/feedback/${id}`);
      setSelected(result.feedback);
    } catch (requestError) {
      setDetailError(requestError.message);
    } finally {
      setDetailLoading(false);
    }
  }

  function changeFilter(setter, value) {
    setter(value);
    setPage(1);
  }

  const summaryCards = [
    { label: "Total feedback", value: stats?.total ?? "—" },
    { label: "Average rating", value: stats ? Number(stats.averageRating).toFixed(1) : "—" },
    { label: "Five-star feedback", value: stats?.fiveStarCount ?? "—" },
    { label: "Received this month", value: stats?.thisMonth ?? "—" },
  ];

  return (
    <div className="sd-feedback-management">
      <section className="sd-feedback-summary" aria-label="Feedback summary">
        {summaryCards.map((card) => (
          <article className="sd-feedback-stat" key={card.label}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </article>
        ))}
      </section>

      <section className="sd-panel sd-feedback-panel">
        <div className="sd-feedback-panel-heading">
          <div>
            <h2>Customer feedback</h2>
            <p>Feedback is linked to its appointment and current patient profile.</p>
          </div>
          <button
            type="button"
            className="sd-action sd-feedback-refresh"
            disabled={loading}
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        </div>

        {stats && (
          <div className="sd-feedback-distribution" aria-label="Rating distribution">
            {[5, 4, 3, 2, 1].map((value) => {
              const count = stats.ratingDistribution[value] || 0;
              const width = stats.total ? `${(count / stats.total) * 100}%` : "0%";
              return (
                <div className="sd-feedback-rating-row" key={value}>
                  <span>{value} <Star size={13} fill="currentColor" /></span>
                  <div className="sd-feedback-rating-track"><span style={{ width }} /></div>
                  <strong>{count}</strong>
                </div>
              );
            })}
          </div>
        )}

        <div className="sd-feedback-filters">
          <label>
            Search patient or appointment
            <input
              type="search"
              value={search}
              onChange={(event) => changeFilter(setSearch, event.target.value)}
              placeholder="Name or appointment reference"
            />
          </label>
          <label>
            Rating
            <select value={rating} onChange={(event) => changeFilter(setRating, event.target.value)}>
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} onChange={(event) => changeFilter(setFrom, event.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(event) => changeFilter(setTo, event.target.value)} />
          </label>
        </div>

        {error && <p className="sd-feedback-error" role="alert">{error}</p>}
        {loading && <p className="sd-feedback-state" role="status">Loading feedback records...</p>}
        {!loading && !error && feedback.length === 0 && (
          <div className="sd-feedback-empty">
            <MessageSquareText size={28} />
            <strong>No feedback found</strong>
            <span>Completed visits with submitted feedback will appear here.</span>
          </div>
        )}
        {!loading && !error && feedback.length > 0 && (
          <>
            <div className="sd-feedback-table-wrap">
              <table className="sd-feedback-table">
                <thead>
                  <tr><th>Patient</th><th>Appointment</th><th>Rating</th><th>Submitted</th><th>Comments</th><th /></tr>
                </thead>
                <tbody>
                  {feedback.map((item) => (
                    <tr key={item._id}>
                      <td data-label="Patient">{item.patientId?.fullName || "Patient profile unavailable"}</td>
                      <td data-label="Appointment">{item.appointmentReferenceId}</td>
                      <td data-label="Rating"><span className="sd-feedback-stars">{item.rating} <Star size={14} fill="currentColor" /></span></td>
                      <td data-label="Submitted">{new Date(item.submittedAt).toLocaleString("en-IN")}</td>
                      <td data-label="Comments" className="sd-feedback-comment-cell">{item.comments || "—"}</td>
                      <td data-label="Details">
                        <button type="button" className="sd-feedback-view" onClick={() => openDetails(item._id)}>View</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="sd-feedback-pagination">
              <span>{pagination.total} feedback record{pagination.total === 1 ? "" : "s"}</span>
              <div>
                <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} aria-label="Previous feedback page"><ChevronLeft size={17} /> Previous</button>
                <span>Page {pagination.totalPages ? page : 0} of {pagination.totalPages}</span>
                <button type="button" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)} aria-label="Next feedback page">Next <ChevronRight size={17} /></button>
              </div>
            </div>
          </>
        )}
      </section>

      {detailError && (
        <div className="sd-feedback-detail-error" role="alert">
          {detailError}
          <button type="button" onClick={() => setDetailError("")}>Dismiss</button>
        </div>
      )}
      {detailLoading && <p className="sd-feedback-state" role="status">Loading feedback details...</p>}
      {selected && (
        <div className="sd-feedback-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelected(null);
        }}>
          <section className="sd-feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="sd-feedback-detail-title">
            <header>
              <div>
                <span>FEEDBACK DETAILS</span>
                <h2 id="sd-feedback-detail-title">Customer feedback</h2>
              </div>
              <button type="button" aria-label="Close feedback details" onClick={() => setSelected(null)}><X size={20} /></button>
            </header>
            <dl>
              <div><dt>Patient</dt><dd>{selected.patientId?.fullName || "Patient profile unavailable"}</dd></div>
              <div><dt>Appointment</dt><dd>{selected.appointmentReferenceId}</dd></div>
              <div><dt>Rating</dt><dd className="sd-feedback-stars">{selected.rating} <Star size={15} fill="currentColor" /></dd></div>
              <div><dt>Submitted</dt><dd>{new Date(selected.submittedAt).toLocaleString("en-IN")}</dd></div>
            </dl>
            <div className="sd-feedback-detail-comments">
              <strong>Comments</strong>
              <p>{selected.comments || "No written comments were provided."}</p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default FeedbackManagement;
