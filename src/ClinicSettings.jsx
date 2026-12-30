import { useCallback, useEffect, useState } from "react";
import { Plus, Settings2, Trash2 } from "lucide-react";
import { apiRequest } from "./api.js";
import "./Operations.css";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SERVICES = [
  "General Checkup",
  "General Dentistry",
  "Teeth Cleaning",
  "Cosmetic Dentistry",
  "Root Canal Treatment",
  "Dental Implants",
  "Orthodontics",
  "Braces",
  "Teeth Whitening",
  "Tooth Extraction",
  "Other",
];

function ClinicSettings() {
  const [settings, setSettings] = useState(null);
  const [holidaysText, setHolidaysText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/clinic-settings");
      setSettings(result.settings);
      setHolidaysText(result.settings.holidays.join(", "));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function updateHour(dayOfWeek, key, value) {
    setSettings((current) => ({
      ...current,
      workingHours: current.workingHours.map((item) =>
        item.dayOfWeek === dayOfWeek ? { ...item, [key]: value } : item
      ),
    }));
  }

  function updateService(index, key, value) {
    setSettings((current) => ({
      ...current,
      serviceDurations: current.serviceDurations.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: key === "durationMinutes" ? Number(value) : value } : item
      ),
    }));
  }

  function updateResource(index, key, value) {
    setSettings((current) => ({
      ...current,
      resources: current.resources.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item
      ),
    }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest("/clinic-settings", {
        method: "PATCH",
        body: JSON.stringify({
          timezone: settings.timezone,
          workingHours: settings.workingHours,
          holidays: holidaysText.split(",").map((item) => item.trim()).filter(Boolean),
          resources: settings.resources,
          defaultAppointmentDurationMinutes: Number(settings.defaultAppointmentDurationMinutes),
          serviceDurations: settings.serviceDurations,
          proposalHoldMinutes: Number(settings.proposalHoldMinutes),
        }),
      });
      setSettings(result.settings);
      setNotice(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="sd-panel admin-panel" role="status">Loading clinic settings...</section>;
  if (!settings) return <section className="sd-panel admin-panel"><p className="operations-error">{error || "Clinic settings are unavailable."}</p></section>;

  return (
    <section className="sd-panel admin-panel sd-operations">
      <div className="sd-panel-heading">
        <div className="operations-title"><Settings2 size={22} /><h2>Clinic Settings</h2></div>
      </div>
      <p className="operations-intro">These configurable rules drive customer time options, schedule validation and proposal hold expiry.</p>
      {notice && <p className="operations-notice" role="status">{notice}</p>}
      {error && <p className="operations-error" role="alert">{error}</p>}
      <form className="operations-form" onSubmit={save}>
        <div className="operations-form-grid">
          <label>Clinic timezone<input value={settings.timezone} onChange={(event) => setSettings({ ...settings, timezone: event.target.value })} placeholder="IANA timezone, e.g. Asia/Kolkata" required /></label>
          <label>Default appointment duration (minutes)<input type="number" min="5" max="480" value={settings.defaultAppointmentDurationMinutes} onChange={(event) => setSettings({ ...settings, defaultAppointmentDurationMinutes: event.target.value })} required /></label>
          <label>Proposal hold duration (minutes)<input type="number" min="5" max="10080" value={settings.proposalHoldMinutes} onChange={(event) => setSettings({ ...settings, proposalHoldMinutes: event.target.value })} required /></label>
          <label>Clinic holidays (comma-separated)<input value={holidaysText} onChange={(event) => setHolidaysText(event.target.value)} placeholder="YYYY-MM-DD, YYYY-MM-DD" /></label>
        </div>

        <h3>Clinic working hours</h3>
        <div className="operations-days">
          {settings.workingHours.slice().sort((a, b) => a.dayOfWeek - b.dayOfWeek).map((day) => (
            <div className="operations-day" key={day.dayOfWeek}>
              <label className="operations-check"><input type="checkbox" checked={day.isOpen} onChange={(event) => updateHour(day.dayOfWeek, "isOpen", event.target.checked)} />{DAYS[day.dayOfWeek]}</label>
              <input aria-label={`${DAYS[day.dayOfWeek]} opens`} type="time" value={day.startTime} disabled={!day.isOpen} onChange={(event) => updateHour(day.dayOfWeek, "startTime", event.target.value)} />
              <input aria-label={`${DAYS[day.dayOfWeek]} closes`} type="time" value={day.endTime} disabled={!day.isOpen} onChange={(event) => updateHour(day.dayOfWeek, "endTime", event.target.value)} />
            </div>
          ))}
        </div>

        <div className="operations-subheading">
          <h3>Service durations</h3>
          <button type="button" onClick={() => setSettings({ ...settings, serviceDurations: [...settings.serviceDurations, { service: "", durationMinutes: settings.defaultAppointmentDurationMinutes }] })}><Plus size={15} /> Add service duration</button>
        </div>
        <div className="operations-settings-list">
          {settings.serviceDurations.map((service, index) => (
            <div className="operations-settings-row" key={`service-${index}`}>
              <select aria-label="Service name" value={service.service} onChange={(event) => updateService(index, "service", event.target.value)} required>
                <option value="">Select a service</option>
                {SERVICES.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
              <input aria-label="Service duration in minutes" type="number" min="5" max="480" value={service.durationMinutes} onChange={(event) => updateService(index, "durationMinutes", event.target.value)} required />
              <button type="button" aria-label="Remove service duration" onClick={() => setSettings({ ...settings, serviceDurations: settings.serviceDurations.filter((_, itemIndex) => index !== itemIndex) })}><Trash2 size={17} /></button>
            </div>
          ))}
          {!settings.serviceDurations.length && <p className="operations-muted">Services use the configurable default duration until overrides are added.</p>}
        </div>

        <div className="operations-subheading">
          <h3>Rooms and resources</h3>
          <button type="button" onClick={() => setSettings({ ...settings, resources: [...settings.resources, { resourceId: "", name: "", isActive: true }] })}><Plus size={15} /> Add resource</button>
        </div>
        <div className="operations-settings-list">
          {settings.resources.map((resource, index) => (
            <div className="operations-settings-row operations-resource-row" key={`resource-${index}`}>
              <input aria-label="Resource identifier" value={resource.resourceId} onChange={(event) => updateResource(index, "resourceId", event.target.value)} placeholder="Unique key (e.g. room-1)" required />
              <input aria-label="Resource name" value={resource.name} onChange={(event) => updateResource(index, "name", event.target.value)} placeholder="Room name" required />
              <label className="operations-check"><input type="checkbox" checked={resource.isActive} onChange={(event) => updateResource(index, "isActive", event.target.checked)} />Active</label>
              <button type="button" aria-label="Remove resource" onClick={() => setSettings({ ...settings, resources: settings.resources.filter((_, itemIndex) => itemIndex !== index) })}><Trash2 size={17} /></button>
            </div>
          ))}
          {!settings.resources.length && <p className="operations-muted">No room/resource constraint is configured. Adding active resources makes a resource assignment required for reservations.</p>}
        </div>

        <div className="operations-save-row">
          <button type="submit" className="sd-action admin-btn" disabled={saving}>{saving ? "Saving..." : "Save clinic settings"}</button>
        </div>
      </form>
    </section>
  );
}

export default ClinicSettings;
