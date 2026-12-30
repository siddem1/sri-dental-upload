import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Edit3,
  KeyRound,
  Plus,
  Search,
  Shield,
  Trash2,
  UserRound,
  UserX,
  X,
} from "lucide-react";
import { apiRequest } from "./api.js";
import "./AccountManagement.css";

const EMPTY_FORM = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
  role: "admin",
};

function roleLabel(role) {
  return role === "super_admin" ? "Super Admin" : "Admin";
}

function AccountManagement({ admin }) {
  const isSuperAdmin = admin.role === "super_admin";
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        search,
        role: roleFilter,
        status: statusFilter,
      });
      const result = await apiRequest(`/admins?${params.toString()}`);
      setAccounts(result.accounts);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search, statusFilter]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  function openCreate() {
    setForm({ ...EMPTY_FORM });
    setModal({ type: "create" });
    setError("");
  }

  function openEdit(account) {
    setForm({
      ...EMPTY_FORM,
      name: account.name,
      email: account.email,
      role: account.role,
    });
    setModal({ type: "edit", account });
    setError("");
  }

  function openPasswordReset(account) {
    setForm({ ...EMPTY_FORM });
    setModal({ type: "reset", account });
    setError("");
  }

  function closeModal() {
    if (!saving) setModal(null);
  }

  function updateField(event) {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  }

  async function submitModal(event) {
    event.preventDefault();
    setError("");

    if (
      (modal.type === "create" || modal.type === "reset") &&
      form.password !== form.confirmPassword
    ) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      let result;
      if (modal.type === "create") {
        result = await apiRequest("/admins", {
          method: "POST",
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            password: form.password,
            confirmPassword: form.confirmPassword,
          }),
        });
      } else if (modal.type === "edit") {
        result = await apiRequest(`/admins/${modal.account.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            role: form.role,
          }),
        });
      } else {
        result = await apiRequest(
          `/admins/${modal.account.id}/password`,
          {
            method: "PATCH",
            body: JSON.stringify({
              password: form.password,
              confirmPassword: form.confirmPassword,
            }),
          }
        );
      }

      setModal(null);
      setNotice({ type: "success", text: result.message });
      await loadAccounts();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function setAccountActive(account, isActive) {
    if (
      !isActive &&
      !window.confirm(`Deactivate ${account.name}'s account?`)
    ) {
      return;
    }

    setError("");
    try {
      const result = await apiRequest(`/admins/${account.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      setNotice({ type: "success", text: result.message });
      await loadAccounts();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteAccount(account) {
    if (
      !window.confirm(
        `Permanently delete ${account.name}'s administrator account?`
      )
    ) {
      return;
    }

    setError("");
    try {
      const result = await apiRequest(`/admins/${account.id}`, {
        method: "DELETE",
      });
      setNotice({ type: "success", text: result.message });
      await loadAccounts();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const modalTitle = {
    create: "Create Admin Account",
    edit: "Edit Administrator",
    reset: "Reset Administrator Password",
  }[modal?.type];

  return (
    <section className="sd-panel admin-panel sd-accounts">
      <div className="sd-accounts-heading">
        <div>
          <div className="sd-accounts-title">
            <Shield size={22} />
            <h2>Account Management</h2>
          </div>
          <p>Manage administrator access to the clinic workspace.</p>
        </div>
        <button
          type="button"
          className="sd-action admin-btn sd-account-create"
          onClick={openCreate}
        >
          <Plus size={17} />
          Create Account
        </button>
      </div>

      {notice && (
        <div
          className={`sd-account-notice ${notice.type}`}
          role="status"
        >
          <Check size={17} />
          {notice.text}
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {error && !modal && (
        <p className="sd-account-error" role="alert">{error}</p>
      )}

      <div className="sd-account-filters">
        <label className="sd-account-search">
          <Search size={18} />
          <span className="sd-account-sr-only">Search administrators</span>
          <input
            type="search"
            placeholder="Search name or email..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label>
          <span className="sd-account-sr-only">Filter by role</span>
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
          >
            <option value="all">All roles</option>
            <option value="super_admin">Super Admin</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label>
          <span className="sd-account-sr-only">Filter by status</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      </div>

      <div className="sd-account-table-wrap admin-table-wrapper">
        <table className="sd-account-table admin-table">
          <thead>
            <tr>
              <th>Administrator</th>
              <th>Role</th>
              <th>Status</th>
              <th>Created</th>
              <th>Available Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5}>
                  <span className="sd-account-loading">
                    <span className="sd-account-spinner" />
                    Loading administrator accounts...
                  </span>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td className="sd-account-empty" colSpan={5}>
                  {error}
                </td>
              </tr>
            ) : accounts.length === 0 ? (
              <tr>
                <td className="sd-account-empty" colSpan={5}>
                  No administrator accounts match these filters.
                </td>
              </tr>
            ) : (
              accounts.map((account) => (
                <tr key={account.id}>
                  <td>
                    <div className="sd-account-person">
                      <span className="sd-account-avatar">
                        <UserRound size={17} />
                      </span>
                      <span>
                        <strong>{account.name}</strong>
                        <small>{account.email}</small>
                      </span>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`sd-account-role status-badge ${account.role}`}
                    >
                      {roleLabel(account.role)}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`sd-account-status status-badge ${
                        account.isActive ? "active" : "inactive"
                      }`}
                    >
                      {account.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    {account.createdAt
                      ? new Date(account.createdAt).toLocaleDateString()
                      : "—"}
                  </td>
                  <td>
                    {isSuperAdmin ? (
                      <div className="sd-account-actions">
                        <button
                          type="button"
                          title="Edit account"
                          aria-label={`Edit ${account.name}`}
                          onClick={() => openEdit(account)}
                        >
                          <Edit3 size={16} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          title="Reset password"
                          aria-label={`Reset password for ${account.name}`}
                          onClick={() => openPasswordReset(account)}
                        >
                          <KeyRound size={16} />
                          <span>Reset</span>
                        </button>
                        <button
                          type="button"
                          title={account.isActive ? "Deactivate" : "Activate"}
                          aria-label={`${account.isActive ? "Deactivate" : "Activate"} ${account.name}`}
                          onClick={() =>
                            setAccountActive(account, !account.isActive)
                          }
                        >
                          {account.isActive ? (
                            <UserX size={16} />
                          ) : (
                            <Check size={16} />
                          )}
                          <span>
                            {account.isActive ? "Deactivate" : "Activate"}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="danger"
                          title="Delete account"
                          aria-label={`Delete ${account.name}`}
                          onClick={() => deleteAccount(account)}
                        >
                          <Trash2 size={16} />
                          <span>Delete</span>
                        </button>
                      </div>
                    ) : (
                      <span className="sd-account-no-actions">
                        Admin accounts can only be created
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modal && (
        <div
          className="sd-account-modal-backdrop admin-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <section
            className="sd-account-modal admin-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sd-account-modal-title"
          >
            <div className="sd-account-modal-heading">
              <div>
                <span className="sd-account-modal-icon">
                  <Shield size={20} />
                </span>
                <h3 id="sd-account-modal-title">{modalTitle}</h3>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={closeModal}
                disabled={saving}
              >
                <X size={20} />
              </button>
            </div>

            <form className="sd-account-form" onSubmit={submitModal}>
              {modal.type !== "reset" && (
                <>
                  <label>
                    Full name
                    <input
                      name="name"
                      value={form.name}
                      onChange={updateField}
                      maxLength={100}
                      autoComplete="name"
                      required
                    />
                  </label>
                  <label>
                    Email address
                    <input
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={updateField}
                      maxLength={254}
                      autoComplete="email"
                      required
                    />
                  </label>
                </>
              )}

              {modal.type === "edit" && isSuperAdmin && (
                <label>
                  Role
                  <select
                    name="role"
                    value={form.role}
                    onChange={updateField}
                  >
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </label>
              )}

              {(modal.type === "create" || modal.type === "reset") && (
                <>
                  <label>
                    {modal.type === "reset" ? "New password" : "Password"}
                    <input
                      name="password"
                      type="password"
                      value={form.password}
                      onChange={updateField}
                      minLength={12}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <label>
                    Confirm password
                    <input
                      name="confirmPassword"
                      type="password"
                      value={form.confirmPassword}
                      onChange={updateField}
                      minLength={12}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <small className="sd-account-password-hint">
                    Passwords must be at least 12 characters.
                  </small>
                </>
              )}

              {error && (
                <p className="sd-account-error" role="alert">{error}</p>
              )}
              <div className="sd-account-modal-actions">
                <button
                  type="button"
                  className="sd-account-cancel"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="sd-action admin-btn"
                  disabled={saving}
                >
                  {saving ? "Saving..." : modal.type === "reset" ? "Reset Password" : modal.type === "edit" ? "Save Changes" : "Create Account"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

export default AccountManagement;
