import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";

export default function PersistentWhatsAppLogs({ loadLogs, admin }) {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ success: 0, failure: 0, total: 0 });
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0, pageSize: 25 });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(1);
  const [state, setState] = useState("loading");
  const [retrying, setRetrying] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setState("loading");
    setMessage("");
    try {
      const data = await loadLogs({ search, status, page, pageSize: 25 });
      setRows(Array.isArray(data?.logs) ? data.logs : []);
      setCounts(data?.counts || { success: 0, failure: 0, total: 0 });
      setPagination(data?.pagination || { page: 1, pages: 1, total: 0, pageSize: 25 });
      setState("ready");
    } catch (error) {
      setRows([]);
      setState("error");
      setMessage(error.message);
    }
  }

  useEffect(() => {
    load();
  }, [search, status, page]);

  async function retry(logId) {
    setRetrying(logId);
    setMessage("");
    try {
      const data = await apiRequest(`/whatsapp/logs/${logId}/retry`, { method: "POST" });
      setMessage(data.status === "SIMULATED" ? "Retry completed successfully." : "Retry attempt failed.");
      await load();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setRetrying("");
    }
  }

  return (
    <section className="sd-panel mock-whatsapp-panel" aria-labelledby="persistent-whatsapp-log-heading">
      <div className="mock-whatsapp-heading">
        <div>
          <h2 id="persistent-whatsapp-log-heading">Persistent WhatsApp Logs</h2>
          <p className="mock-whatsapp-mode">Mock Mode - No real WhatsApp messages sent</p>
        </div>
        <button type="button" className="sd-action mock-whatsapp-refresh" disabled={state === "loading"} onClick={load}>
          Refresh
        </button>
      </div>

      <div className="whatsapp-log-counts" aria-label="WhatsApp log counts">
        <span><strong>{counts.success}</strong> successes</span>
        <span><strong>{counts.failure}</strong> failures</span>
        <span><strong>{counts.total}</strong> total</span>
      </div>

      <div className="whatsapp-log-controls">
        <input
          type="search"
          aria-label="Search WhatsApp logs"
          placeholder="Search reference, mobile or type..."
          value={search}
          onChange={(event) => { setPage(1); setSearch(event.target.value); }}
        />
        <select
          aria-label="Filter WhatsApp log status"
          value={status}
          onChange={(event) => { setPage(1); setStatus(event.target.value); }}
        >
          <option value="All">All statuses</option>
          <option value="SIMULATED">Success</option>
          <option value="MOCK_FAILED">Failed</option>
          <option value="RETRYING">Retrying</option>
          <option value="LOG_ERROR">Log error</option>
        </select>
      </div>

      {message && <p className={state === "error" ? "whatsapp-log-error" : "whatsapp-log-message"} role="status">{message}</p>}
      {state === "loading" && <p className="mock-whatsapp-caption" role="status">Loading persistent notifications...</p>}
      {state === "error" && !message && <p className="mock-whatsapp-caption" role="alert">Could not load WhatsApp logs.</p>}
      {state === "ready" && rows.length > 0 && (
        <div className="mock-whatsapp-table-wrap">
          <table className="mock-whatsapp-table">
            <thead><tr>
              <th>Reference</th><th>Mobile</th><th>Notification</th><th>Preview</th>
              <th>Status</th><th>Created</th><th>Retries</th><th>Action</th>
            </tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.id}>
                <td data-label="Reference">{row.referenceId || "Legacy"}</td>
                <td data-label="Mobile">{row.maskedMobile || "Unavailable"}</td>
                <td data-label="Notification">{row.notificationType || row.type}</td>
                <td data-label="Preview">{row.preview}</td>
                <td data-label="Status"><span className={`mock-whatsapp-status ${String(row.status).toLowerCase().replaceAll("_", "-")}`}>{row.status}</span></td>
                <td data-label="Created">{row.createdAt ? new Date(row.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "-"}</td>
                <td data-label="Retries">{row.retryCount || 0}/3</td>
                <td data-label="Action">
                  {admin?.role === "super_admin" && row.status === "MOCK_FAILED" && (row.retryCount || 0) < 3 ? (
                    <button type="button" className="sd-action" disabled={retrying === row.id} onClick={() => retry(row.id)}>
                      {retrying === row.id ? "Retrying..." : "Retry"}
                    </button>
                  ) : <span aria-label="Retry unavailable">-</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {state === "ready" && !rows.length && <p className="mock-whatsapp-caption">No matching WhatsApp events.</p>}
      {state === "ready" && pagination.pages > 1 && (
        <div className="whatsapp-log-pagination">
          <button type="button" className="sd-action" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.pages}</span>
          <button type="button" className="sd-action" disabled={page >= pagination.pages} onClick={() => setPage((value) => value + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
