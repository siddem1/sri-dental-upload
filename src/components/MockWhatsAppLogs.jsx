import { useEffect, useState } from "react";

// loadLogs must be a stable function that returns the parsed logs array.
export default function MockWhatsAppLogs({ loadLogs }) {
  const [rows, setRows] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState("loading");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await loadLogs();
        if (!Array.isArray(data)) throw new Error();
        if (active) { setRows(data); setState("ready"); }
      } catch {
        if (active) { setRows([]); setState("error"); }
      }
    }
    load();
    return () => { active = false; };
  }, [loadLogs, refresh]);
  return <section className="sd-panel mock-whatsapp-panel" aria-labelledby="whatsapp-log-heading">
    <div className="mock-whatsapp-heading">
      <div>
        <h2 id="whatsapp-log-heading">WhatsApp Logs</h2>
        <p className="mock-whatsapp-mode">Mock Mode – No real WhatsApp messages sent</p>
      </div>
      <button type="button" className="sd-action mock-whatsapp-refresh" disabled={state==="loading"}
        onClick={() => {setState("loading"); setRefresh(v=>v+1);}}>Refresh</button>
    </div>
    <p className="mock-whatsapp-caption" role="status">{state==="error" ? "Could not load logs. Check permissions and mock mode." :
      state==="loading" ? "Loading simulated notifications…" : rows.length ? "Latest 50 events since server startup." : "No simulated events yet."}</p>
    {state==="ready" && rows.length>0 && <div className="mock-whatsapp-table-wrap">
      <table className="mock-whatsapp-table"><thead><tr>
        <th>Notification type</th><th>Message preview</th><th>Simulation status</th><th>Date and time</th>
      </tr></thead><tbody>{rows.map((r,i)=><tr key={r.createdAt+i}>
        <td data-label="Notification type">{r.type}</td>
        <td data-label="Message preview">{r.preview}</td>
        <td data-label="Simulation status"><span className={`mock-whatsapp-status ${r.status.toLowerCase().replaceAll("_","-")}`}>{r.status}</span></td>
        <td data-label="Date and time">{new Date(r.createdAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</td>
      </tr>)}</tbody></table>
    </div>}
  </section>;
}
