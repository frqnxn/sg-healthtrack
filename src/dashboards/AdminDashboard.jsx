// src/dashboards/AdminDashboard.jsx
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import AdminCompanies from "../admin/AdminCompanies";
import AdminCompanyDetail from "../admin/AdminCompanyDetail";
import AdminFinancialDashboard from "../dashboards/AdminFinancialDashboard";
import NotificationBell from "../components/NotificationBell";

/* =========================================================
   CONFIG (adjust if your schema differs)
   ========================================================= */
const PROFILE_TABLE = "profiles"; // expects: id, full_name
const PATIENT_PROFILE_TABLE = "patient_profiles"; // expects: patient_id, contact_no, address, gender, age, civil_status
const PATIENT_PROFILE_SOFT_DELETE_FIELD = "is_deleted";

/* ---------------------------------------------------------
   Small helpers
--------------------------------------------------------- */
function toLower(x) {
  return String(x || "").trim().toLowerCase();
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

// "YYYY-MM-DD"
function toDateKey(d) {
  if (!d) return "";
  if (typeof d === "string") return d.slice(0, 10);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function fmtDate(d) {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString();
  } catch {
    return String(d);
  }
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return String(iso);
  }
}

// Build ISO from date ("YYYY-MM-DD") and time ("HH:MM")
function combineLocalISO(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
  return dt.toISOString();
}

// Generate time slots (e.g., 06:00-16:00 every 30 mins)
function generateSlots({ start = "06:00", end = "16:00", stepMins = 30 } = {}) {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);

  let cur = sh * 60 + sm;
  const endM = eh * 60 + em;

  const out = [];
  while (cur <= endM) {
    const hh = Math.floor(cur / 60);
    const mm = cur % 60;
    out.push(`${pad2(hh)}:${pad2(mm)}`);
    cur += stepMins;
  }
  return out;
}

function downloadCSV(filename, rows) {
  // rows = array of objects
  const safe = (v) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    // escape quotes and wrap if needed
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const headers = Array.from(
    rows.reduce((set, r) => {
      Object.keys(r || {}).forEach((k) => set.add(k));
      return set;
    }, new Set())
  );

  const lines = [];
  lines.push(headers.map(safe).join(","));
  for (const r of rows) {
    lines.push(headers.map((h) => safe(r?.[h])).join(","));
  }

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ---------------------------------------------------------
   Modal shell
--------------------------------------------------------- */
function Modal({ open, title, onClose, children, footer, width = "min(920px, 96vw)" }) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        display: "grid",
        placeItems: "center",
        zIndex: 9999,
        padding: 16,
      }}
    >
      <div
        className="card"
        style={{
          width,
          maxHeight: "88vh",
          overflow: "auto",
          padding: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{title}</div>
          <button className="btn" onClick={onClose} style={{ padding: "6px 10px" }}>
            ✕
          </button>
        </div>

        <div style={{ marginTop: 12 }}>{children}</div>
        {footer ? <div style={{ marginTop: 14 }}>{footer}</div> : null}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   Right-side Drawer (Patient details)
--------------------------------------------------------- */
function Drawer({ open, title, onClose, children, width = 460 }) {
  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.45)",
          zIndex: 9998,
        }}
      />
      {/* Panel */}
      <div
        role="dialog"
        aria-modal="true"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          height: "100vh",
          width,
          maxWidth: "96vw",
          zIndex: 9999,
          padding: 12,
        }}
      >
        <div className="card" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
          <div
            style={{
              padding: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              borderBottom: "1px solid rgba(148,163,184,0.18)",
            }}
          >
            <div style={{ fontWeight: 900 }}>{title}</div>
            <button className="btn" onClick={onClose} style={{ padding: "6px 10px" }}>
              ✕
            </button>
          </div>

          <div style={{ padding: 14, overflow: "auto" }}>{children}</div>
        </div>
      </div>
    </>
  );
}

function Section({ title, children }) {
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontWeight: 800, opacity: 0.92, marginBottom: 8 }}>{title}</div>
      <div className="card" style={{ padding: 12 }}>
        {children}
      </div>
    </div>
  );
}

function Field({ label, value, mono = false }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 10, padding: "6px 0" }}>
      <div style={{ fontSize: 12, opacity: 0.75 }}>{label}</div>
      <div style={{ fontSize: 13, fontFamily: mono ? "monospace" : undefined }}>{value ?? "—"}</div>
    </div>
  );
}

/* ---------------------------------------------------------
   Patient Edit Modal
--------------------------------------------------------- */
function PatientEditModal({ open, onClose, patientRow, onSave }) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const [fullName, setFullName] = useState("");
  const [contactNo, setContactNo] = useState("");
  const [address, setAddress] = useState("");
  const [gender, setGender] = useState("");
  const [age, setAge] = useState("");
  const [civilStatus, setCivilStatus] = useState("");

  const [packageAvailed, setPackageAvailed] = useState(false);
  const [packageName, setPackageName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash"); // cash | online_banking | e_wallet

  useEffect(() => {
    if (!open) return;
    setErr("");
    setSaving(false);
    setFullName(patientRow?.full_name || "");
    setContactNo(patientRow?.contact_no || "");
    setAddress(patientRow?.address || "");
    setGender(patientRow?.gender || "");
    setAge(patientRow?.age ?? "");
    setCivilStatus(patientRow?.civil_status || "");
  }, [open, patientRow]);

  async function handleSave() {
    if (!patientRow?.patient_id) return;
    setSaving(true);
    setErr("");

    try {
      const patient_id = patientRow.patient_id;

      // Update profile name
      if (fullName.trim()) {
        const { error: e1 } = await supabase
          .from(PROFILE_TABLE)
          .update({ full_name: fullName.trim() })
          .eq("id", patient_id);

        // If RLS blocks it, surface a clear message
        if (e1) throw new Error(`Cannot update ${PROFILE_TABLE}.full_name: ${e1.message}`);
      }

      // Upsert patient_profile fields
      const payload = {
        patient_id,
        contact_no: contactNo.trim() || null,
        address: address.trim() || null,
        gender: gender.trim() || null,
        age: age === "" ? null : Number(age),
        civil_status: civilStatus.trim() || null,
      };

      const { error: e2 } = await supabase.from(PATIENT_PROFILE_TABLE).upsert([payload], { onConflict: "patient_id" });

      if (e2) throw new Error(`Cannot upsert ${PATIENT_PROFILE_TABLE}: ${e2.message}`);

      await onSave?.();
      onClose?.();
    } catch (e) {
      setErr(e?.message || "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Edit Patient Information"
      onClose={onClose}
      width="min(640px, 96vw)"
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-approve" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      }
    >
      {!patientRow ? null : (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ fontSize: 12, opacity: 0.75 }}>
            Patient ID: <span style={{ fontFamily: "monospace" }}>{patientRow.patient_id}</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Full Name</div>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} style={{ width: "100%" }} />
            </div>
            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Contact No</div>
              <input value={contactNo} onChange={(e) => setContactNo(e.target.value)} style={{ width: "100%" }} />
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Address</div>
            <input value={address} onChange={(e) => setAddress(e.target.value)} style={{ width: "100%" }} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Gender</div>
              <input value={gender} onChange={(e) => setGender(e.target.value)} style={{ width: "100%" }} />
            </div>
            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Age</div>
              <input
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                style={{ width: "100%" }}
                min={0}
              />
            </div>
            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Civil Status</div>
              <input value={civilStatus} onChange={(e) => setCivilStatus(e.target.value)} style={{ width: "100%" }} />
            </div>
          </div>

          {err ? <div style={{ color: "rgba(248,113,113,0.95)", fontSize: 13 }}>{err}</div> : null}

          <div style={{ fontSize: 12, opacity: 0.7 }}>
            Note: If this save fails, it’s usually because of Supabase RLS permissions. You may need admin policies for{" "}
            <b>{PROFILE_TABLE}</b> and <b>{PATIENT_PROFILE_TABLE}</b>.
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------
   Availability Calendar (month view + booked times)
--------------------------------------------------------- */
function AvailabilityCalendar({
  monthCursor,
  onMonthChange,
  selectedDateKey,
  onSelectDateKey,
  bookedMap,
}) {
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const startDay = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < startDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  const monthLabel = firstOfMonth.toLocaleString(undefined, { month: "long", year: "numeric" });

  return (
    <div className="card" style={{ padding: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ fontWeight: 700 }}>{monthLabel}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn"
            onClick={() => onMonthChange(new Date(year, month - 1, 1))}
            style={{ padding: "6px 10px" }}
            title="Previous month"
          >
            ←
          </button>
          <button
            className="btn"
            onClick={() => onMonthChange(new Date(year, month + 1, 1))}
            style={{ padding: "6px 10px" }}
            title="Next month"
          >
            →
          </button>
        </div>
      </div>

      <div
        style={{
          marginTop: 10,
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 6,
          fontSize: 12,
          opacity: 0.75,
        }}
      >
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x) => (
          <div key={x} style={{ textAlign: "center" }}>
            {x}
          </div>
        ))}
      </div>

      <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
        {cells.map((d, idx) => {
          if (!d) return <div key={`b-${idx}`} style={{ height: 42 }} />;

          const key = toDateKey(d);
          const isSelected = selectedDateKey === key;
          const bookedCount = (bookedMap?.[key] || []).length;

          const isSunday = d.getDay() === 0;
          const isDisabled = isSunday;

          return (
            <button
              key={key}
              className="btn"
              disabled={isDisabled}
              onClick={() => {
                if (isDisabled) return;
                onSelectDateKey(key);
              }}
              style={{
                height: 42,
                padding: 0,
                position: "relative",
                opacity: isDisabled ? 0.35 : 1,
                cursor: isDisabled ? "not-allowed" : "pointer",
                borderRadius: 12,
                border: isSelected ? "1px solid rgba(59,130,246,0.55)" : undefined,
                boxShadow: isSelected ? "0 0 0 2px rgba(59,130,246,0.15) inset" : undefined,
              }}
              title={isDisabled ? "Closed on Sundays" : bookedCount ? `${bookedCount} booked slot(s)` : "No bookings"}
            >
              <div style={{ fontWeight: 700 }}>{d.getDate()}</div>
              {bookedCount > 0 ? (
                <div
                  style={{
                    position: "absolute",
                    right: 8,
                    bottom: 7,
                    fontSize: 11,
                    padding: "2px 6px",
                    borderRadius: 999,
                    background: "rgba(148,163,184,0.14)",
                    border: "1px solid rgba(148,163,184,0.25)",
                    opacity: 0.9,
                  }}
                >
                  {bookedCount}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      <div style={{ marginTop: 10, fontSize: 12, opacity: 0.7, lineHeight: 1.4 }}>
        Tip: numbers show how many scheduled slots exist on that date.
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   Admin Dashboard
--------------------------------------------------------- */
export default function AdminDashboard({ session, page = "appointments" }) {
  const navigate = useNavigate();
  const tab = page || "appointments";
  const [topbarActionsEl, setTopbarActionsEl] = useState(null);
  const [adminNotifs] = useState([]);
  const [staffList, setStaffList] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("admin_staff_accounts") || "[]");
    } catch {
      return [];
    }
  });
  const [staffForm, setStaffForm] = useState({
    full_name: "",
    email: "",
    role: "nurse",
    status: "active",
  });

  // Companies
  const [selectedCompany, setSelectedCompany] = useState(null);

  // Global message
  const [msg, setMsg] = useState("");

  // appointments inbox
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [filter, setFilter] = useState("inbox");
  const [search, setSearch] = useState("");

  // Patients summary (view)
  const [patients, setPatients] = useState([]);
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [patientsMsg, setPatientsMsg] = useState("");

  // NEW: Patients search
  const [patientsSearch, setPatientsSearch] = useState("");

  // NEW: Patient drawer + edit
  const [patientDrawerOpen, setPatientDrawerOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);

  const [editPatientOpen, setEditPatientOpen] = useState(false);

  // manual notification
  const [notifyPatientId, setNotifyPatientId] = useState("");
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyBody, setNotifyBody] = useState("");

  // audit logs
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Patient name cache
  const [patientNameMap, setPatientNameMap] = useState({});

  /* --------------------------
   * Approve Modal State
   * -------------------------- */
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveAppt, setApproveAppt] = useState(null);

  const [usePreferredDate, setUsePreferredDate] = useState(true);
  const [approveDate, setApproveDate] = useState("");
  const [approveTime, setApproveTime] = useState("08:00");

  // Calendar availability
  const [monthCursor, setMonthCursor] = useState(() => new Date());
  const [bookedMap, setBookedMap] = useState({});
  const [availabilityMsg, setAvailabilityMsg] = useState("");
  const [availabilityLoading, setAvailabilityLoading] = useState(false);

  /* --------------------------
   * Reject Modal State
   * -------------------------- */
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectAppt, setRejectAppt] = useState(null);
  const [rejectPreset, setRejectPreset] = useState("No available slot");
  const [rejectCustom, setRejectCustom] = useState("");
  const [rejectError, setRejectError] = useState("");

  /* --------------------------
   * Helpers
   * -------------------------- */
  function patientNameFromId(patientId) {
    const name = patientNameMap?.[patientId];
    return name && String(name).trim() ? String(name).trim() : "(No name)";
  }

  function resetApproveState() {
    setApproveOpen(false);
    setApproveAppt(null);
    setUsePreferredDate(true);
    setApproveDate("");
    setApproveTime("08:00");
    setAvailabilityMsg("");
    setAvailabilityLoading(false);
  }

  function resetRejectState() {
    setRejectOpen(false);
    setRejectAppt(null);
    setRejectPreset("No available slot");
    setRejectCustom("");
    setRejectError("");
  }

  function openApproveModal(a) {
    resetRejectState();

    setApproveAppt(a);
    setApproveOpen(true);

    const pref = a?.preferred_date ? String(a.preferred_date).slice(0, 10) : "";
    setUsePreferredDate(true);
    setApproveDate(pref || toDateKey(new Date()));
    setApproveTime("08:00");

    const base = pref ? new Date(pref) : new Date();
    setMonthCursor(new Date(base.getFullYear(), base.getMonth(), 1));
  }

  function openRejectModal(appt) {
    resetApproveState();

    setRejectAppt(appt);
    setRejectPreset("No available slot");
    setRejectCustom("");
    setRejectError("");
    setRejectOpen(true);
  }

  function closeApproveModal() {
    resetApproveState();
  }

  function closeRejectModal() {
    resetRejectState();
  }

  function openPatientDrawer(pRow) {
    setSelectedPatient(pRow);
    setPatientDrawerOpen(true);
  }

  function closePatientDrawer() {
    setPatientDrawerOpen(false);
    // keep selectedPatient so edit can open, but you can null it if you want
  }

  /* --------------------------
   * Name loading (profiles -> fallback to view)
   * -------------------------- */
  async function loadPatientNames(patientIds = []) {
    const ids = Array.from(new Set((patientIds || []).filter(Boolean)));
    if (ids.length === 0) return;

    const missing = ids.filter((id) => !(id in patientNameMap));
    if (missing.length === 0) return;

    const prof = await supabase.from("profiles").select("id, full_name").in("id", missing);

    if (!prof.error) {
      setPatientNameMap((prev) => {
        const next = { ...prev };
        (prof.data || []).forEach((p) => (next[p.id] = (p.full_name || "").trim()));
        return next;
      });
      return;
    }


    const { data: vdata, error: verr } = await supabase
      .from("admin_patient_summary")
      .select("patient_id, full_name")
      .in("patient_id", missing);

    if (verr) return;

    setPatientNameMap((prev) => {
      const next = { ...prev };
      (vdata || []).forEach((p) => (next[p.patient_id] = (p.full_name || "").trim()));
      return next;
    });
  }

  /* --------------------------
   * Load: appointments
   * -------------------------- */
  async function loadAppointments() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("appointments")
      .select(
        "id, appointment_type, preferred_date, scheduled_at, workflow_status, status, rejection_reason, patient_id, created_at"
      )
      .order("created_at", { ascending: false });

    if (error) {
      setMsg(`Failed to load appointments: ${error.message}`);
      setAppointments([]);
      setLoading(false);
      return;
    }

    setAppointments(data || []);
    setLoading(false);

    await loadPatientNames((data || []).map((a) => a.patient_id));
  }

  /* --------------------------
   * Load: admin patient summary
   * -------------------------- */
  async function loadPatients() {
    setPatientsLoading(true);
    setPatientsMsg("");

    const { data, error } = await supabase
      .from("admin_patient_summary")
      .select("*")
      .order("appointment_created_at", { ascending: false, nullsFirst: false });

    if (error) {
      setPatientsMsg(`Failed to load patient summary: ${error.message}`);
      setPatients([]);
      setPatientsLoading(false);
      return;
    }

    setPatients(data || []);
    setPatientsLoading(false);

    await loadPatientNames((data || []).map((x) => x.patient_id));
  }

  /* --------------------------
   * Load: logs
   * -------------------------- */
  async function loadLogs() {
    setLogsLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("activity_logs")
      .select("id, created_at, actor_role, actor_id, patient_id, entity_type, entity_id, action, details")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      setMsg(`Failed to load audit logs: ${error.message}`);
      setLogs([]);
      setLogsLoading(false);
      return;
    }

    setLogs(data || []);
    setLogsLoading(false);

    await loadPatientNames((data || []).map((x) => x.patient_id));
  }

  useEffect(() => {
    loadAppointments();
    loadLogs();
    loadPatients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTopbarActionsEl(document.getElementById("dashboard-utility-actions"));
  }, []);

  useEffect(() => {
    localStorage.setItem("admin_staff_accounts", JSON.stringify(staffList));
  }, [staffList]);

  function addStaff() {
    const name = staffForm.full_name.trim();
    const email = staffForm.email.trim().toLowerCase();
    if (!name || !email) return;
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    setStaffList((prev) => [
      ...prev,
      {
        id,
        full_name: name,
        email,
        role: staffForm.role,
        status: staffForm.status,
        created_at: new Date().toISOString(),
      },
    ]);
    setStaffForm({ full_name: "", email: "", role: "nurse", status: "active" });
  }

  function removeStaff(id) {
    setStaffList((prev) => prev.filter((s) => s.id !== id));
  }

  /* --------------------------
   * Notifications
   * -------------------------- */
  async function createNotification(patient_id, title, body = null) {
    const payload = { patient_id, title, body, is_read: false, read_at: null };
    const { error } = await supabase.from("notifications").insert([payload]);
    return error || null;
  }

  /* =========================================================
   * Ensure steps + requirements exist when APPROVED
   * ========================================================= */
  function defaultRequirementsForType(appointment_type) {
    const t = toLower(appointment_type);
    if (t === "ape") {
      return {
        needs_lab: true,
        needs_xray: true,
        req_cbc: true,
        req_urinalysis: true,
        req_fecalysis: true,
        req_chest_xray: true,
      };
    }
    return {
      needs_lab: true,
      needs_xray: true,
      req_cbc: true,
      req_urinalysis: true,
      req_fecalysis: true,
      req_chest_xray: true,
    };
  }

  async function ensureAppointmentSteps(appointment) {
    const apptId = appointment.id;

    const existing = await supabase.from("appointment_steps").select("*").eq("appointment_id", apptId).maybeSingle();
    if (existing.error) {
      setMsg((m) => m || `Cannot read appointment_steps: ${existing.error.message}`);
      return { ok: false };
    }
    if (existing.data) return { ok: true };

    const payload = {
      appointment_id: apptId,
      registration_status: "completed",
      triage_status: "pending",
      lab_status: "pending",
      xray_status: "pending",
      doctor_status: "pending",
      payment_status: "pending",
      release_status: "pending",
    };

    const ins = await supabase.from("appointment_steps").insert([payload]).select("*").maybeSingle();
    if (ins.error) {
      setMsg((m) => m || `Failed to create appointment_steps: ${ins.error.message}`);
      return { ok: false };
    }
    return { ok: true };
  }

  async function ensureAppointmentRequirements(appointment) {
    const apptId = appointment.id;

    const existing = await supabase
      .from("appointment_requirements")
      .select("*")
      .eq("appointment_id", apptId)
      .maybeSingle();

    if (existing.error) {
      setMsg((m) => m || `Cannot read appointment_requirements: ${existing.error.message}`);
      return { ok: false };
    }
    if (existing.data) return { ok: true };

    const req = defaultRequirementsForType(appointment.appointment_type);
    const ins = await supabase
      .from("appointment_requirements")
      .insert([{ appointment_id: apptId, ...req }])
      .select("*")
      .maybeSingle();

    if (ins.error) {
      setMsg((m) => m || `Failed to create appointment_requirements: ${ins.error.message}`);
      return { ok: false };
    }
    return { ok: true };
  }

  async function onAfterApproved(appointment, scheduled_at) {
    await ensureAppointmentSteps(appointment);
    await ensureAppointmentRequirements(appointment);

    await createNotification(
      appointment.patient_id,
      "Appointment Approved",
      `Your appointment was approved and scheduled at ${new Date(scheduled_at).toLocaleString()}. Please complete the required forms.`
    );
  }

  async function onAfterRejected(appointment, rr) {
    await createNotification(appointment.patient_id, "Appointment Rejected", `Reason: ${rr}`);
  }

  /* =========================================================
   * Availability loader for calendar (monthly)
   * ========================================================= */
  async function loadAvailabilityForMonth(cursorDate) {
    setAvailabilityLoading(true);
    setAvailabilityMsg("");

    const y = cursorDate.getFullYear();
    const m = cursorDate.getMonth();
    const start = new Date(y, m, 1, 0, 0, 0, 0);
    const end = new Date(y, m + 1, 1, 0, 0, 0, 0);

    const occupying = ["approved", "awaiting_forms", "ready_for_triage"];

    const { data, error } = await supabase
      .from("appointments")
      .select("id, scheduled_at, workflow_status, status")
      .gte("scheduled_at", start.toISOString())
      .lt("scheduled_at", end.toISOString());

    if (error) {
      setAvailabilityMsg(`Failed to load availability: ${error.message}`);
      setBookedMap({});
      setAvailabilityLoading(false);
      return;
    }

    const map = {};
    (data || []).forEach((a) => {
      const ws = toLower(a.workflow_status || a.status);
      if (!occupying.includes(ws)) return;
      if (!a.scheduled_at) return;

      const dt = new Date(a.scheduled_at);
      const dateKey = toDateKey(dt);
      const time = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;

      map[dateKey] = map[dateKey] || [];
      map[dateKey].push(time);
    });

    Object.keys(map).forEach((k) => {
      map[k] = Array.from(new Set(map[k])).sort();
    });

    setBookedMap(map);
    setAvailabilityLoading(false);
  }

  useEffect(() => {
    if (!approveOpen) return;
    loadAvailabilityForMonth(monthCursor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approveOpen, monthCursor]);

  useEffect(() => {
    if (!approveOpen) return;
    if (!usePreferredDate) return;
    const pref = approveAppt?.preferred_date ? String(approveAppt.preferred_date).slice(0, 10) : "";
    if (pref) setApproveDate(pref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usePreferredDate, approveAppt, approveOpen]);

  useEffect(() => {
  const channel = supabase
    .channel("admin-live-refresh")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "vitals" },
      () => loadPatients()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "lab_results" },
      () => loadPatients()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "xray_results" },
      () => loadPatients()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "profiles" },
      () => loadPatients()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

  /* =========================================================
   * Update appointment status (auto-remove on approve/reject)
   * ========================================================= */
  async function setWorkflowStatus(appointment, nextWorkflow, rejectionReason = null, scheduled_at_override = null) {
    setMsg("");

    const workflow_status = toLower(nextWorkflow);

    let rr = rejectionReason;
    if (workflow_status === "rejected") {
      if (!rr || !rr.trim()) {
        setMsg("Rejection reason is required.");
        return;
      }
      rr = rr.trim();
    } else {
      rr = null;
    }

    let scheduled_at = appointment.scheduled_at || null;
    if (workflow_status === "approved") {
      scheduled_at = scheduled_at_override || scheduled_at;
      if (!scheduled_at) {
        setMsg("Schedule is required to approve.");
        return;
      }
    }

    const legacyStatus = workflow_status;

    const { error } = await supabase
      .from("appointments")
      .update({
        workflow_status,
        status: legacyStatus,
        rejection_reason: rr,
        scheduled_at,
      })
      .eq("id", appointment.id);

    if (error) {
      setMsg(`Failed to update appointment: ${error.message}`);
      return;
    }

    if (workflow_status === "approved" || workflow_status === "rejected") {
      setAppointments((prev) => prev.filter((x) => x.id !== appointment.id));
    } else {
      setAppointments((prev) =>
        prev.map((x) =>
          x.id === appointment.id ? { ...x, workflow_status, status: legacyStatus, rejection_reason: rr, scheduled_at } : x
        )
      );
    }

    if (workflow_status === "approved") {
      await onAfterApproved(appointment, scheduled_at);
    } else if (workflow_status === "rejected") {
      await onAfterRejected(appointment, rr);
    }

    loadLogs();
    loadPatients();

    setMsg(`Updated appointment to "${workflow_status}".`);
  }

  async function confirmApproveFromModal() {
    if (!approveAppt) return;

    const chosenDate = approveDate;
    const chosenTime = approveTime;

    if (!chosenDate) return setMsg("Please select a schedule date.");
    if (!chosenTime) return setMsg("Please select a schedule time.");

    const day = new Date(chosenDate + "T00:00:00").getDay();
    if (day === 0) {
      setMsg("Clinic is closed on Sundays. Please choose Monday–Saturday.");
      return;
    }

    const booked = bookedMap?.[chosenDate] || [];
    if (booked.includes(chosenTime)) {
      setMsg("That time slot is already booked. Please pick another.");
      return;
    }

    const scheduledISO = combineLocalISO(chosenDate, chosenTime);
    if (!scheduledISO) {
      setMsg("Invalid schedule date/time.");
      return;
    }

    await setWorkflowStatus(approveAppt, "approved", null, scheduledISO);
    closeApproveModal();
  }

  async function confirmRejectFromModal() {
    if (!rejectAppt) return;

    const finalReason = rejectPreset === "Other" ? rejectCustom.trim() : String(rejectPreset || "").trim();

    if (!finalReason) {
      setRejectError("Please enter a rejection reason.");
      return;
    }

    await setWorkflowStatus(rejectAppt, "rejected", finalReason);
    closeRejectModal();
  }

  /* --------------------------
   * Manual Notification
   * -------------------------- */
  async function sendManualNotification() {
    setMsg("");

    const pid = notifyPatientId.trim();
    const t = notifyTitle.trim();

    if (!pid) return setMsg("Patient ID is required.");
    if (!t) return setMsg("Title is required.");

    const err = await createNotification(pid, t, notifyBody.trim() || null);
    if (err) return setMsg(`Failed to send notification: ${err.message}`);

    setMsg("Notification sent.");
    setNotifyTitle("");
    setNotifyBody("");
  }

  function quickFillPatientId(pid) {
    setNotifyPatientId(pid);
    if (!notifyTitle) setNotifyTitle("Clinic Update");
  }

  /* =========================================================
   * Patients: filtered + export + edit/delete
   * ========================================================= */
  const filteredPatients = useMemo(() => {
    const q = patientsSearch.trim().toLowerCase();
    if (!q) return patients;

    return (patients || []).filter((p) => {
      const text = [
        p.full_name,
        p.patient_id,
        p.contact_no,
        p.address,
        p.gender,
        p.civil_status,
        p.appointment_type,
        p.appointment_status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [patients, patientsSearch]);

  function exportPatientsCSV() {
    const rows = (filteredPatients || []).map((p) => ({
      patient_id: p.patient_id,
      full_name: p.full_name || patientNameFromId(p.patient_id),
      contact_no: p.contact_no,
      address: p.address,
      gender: p.gender,
      age: p.age,
      civil_status: p.civil_status,
      appointment_type: p.appointment_type,
      preferred_date: p.preferred_date ? String(p.preferred_date).slice(0, 10) : null,
      appointment_status: p.appointment_status,
      appointment_created_at: p.appointment_created_at,
      vitals_created_at: p.vitals_created_at || p.recorded_at,
      lab_recorded_at: p.lab_recorded_at,
      xray_exam_date: p.xray_exam_date,
      xray_status: p.xray_status,
    }));

    const today = new Date();
    const stamp = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
    downloadCSV(`patients_summary_${stamp}.csv`, rows);
  }

  async function deletePatient(patientRow) {
    if (!patientRow?.patient_id) return;
    const patient_id = patientRow.patient_id;

    // confirm without window.prompt/alert: use a minimal modal-style confirm
    // Here we’ll do a simple confirm() to keep it quick.
    // If you want: I can convert this to a proper modal too.
    // eslint-disable-next-line no-restricted-globals
    const ok = window.confirm("Delete this patient profile? This cannot be easily undone.");
    if (!ok) return;

    setMsg("");

    // Try soft delete first (if field exists) else hard delete
    // NOTE: This deletes from PATIENT_PROFILE_TABLE only (safer). If you also want to delete auth user/profile, do it via admin functions.
    const { error: softErr } = await supabase
      .from(PATIENT_PROFILE_TABLE)
      .update({ [PATIENT_PROFILE_SOFT_DELETE_FIELD]: true })
      .eq("patient_id", patient_id);

    if (softErr) {
      // fallback hard delete
      const { error: hardErr } = await supabase.from(PATIENT_PROFILE_TABLE).delete().eq("patient_id", patient_id);
      if (hardErr) {
        setMsg(`Failed to delete patient: ${hardErr.message}`);
        return;
      }
    }

    setMsg("Patient profile deleted.");
    await loadPatients();
    setPatientDrawerOpen(false);
  }

  /* =========================================================
   * Appointments: filtering
   * ========================================================= */
  const filteredAppointments = useMemo(() => {
    let list = [...appointments];
    const statusKey = (x) => toLower(x.workflow_status || x.status);

    if (filter === "inbox") {
      list = list.filter((a) => statusKey(a) === "pending");
    } else if (filter !== "all") {
      list = list.filter((a) => statusKey(a) === filter);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((a) => {
        const text = [
          a.appointment_type,
          a.workflow_status,
          a.status,
          a.patient_id,
          patientNameFromId(a.patient_id),
          a.rejection_reason,
          a.preferred_date,
          a.scheduled_at,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return text.includes(q);
      });
    }

    return list;
  }, [appointments, filter, search, patientNameMap]);

  /* =========================================================
   * Approve modal: availability derived
   * ========================================================= */
  const selectedBookedTimes = useMemo(() => {
    if (!approveDate) return [];
    return bookedMap?.[approveDate] || [];
  }, [bookedMap, approveDate]);

  const suggestedFreeTimes = useMemo(() => {
    if (!approveDate) return [];
    const booked = new Set(bookedMap?.[approveDate] || []);
    const all = generateSlots({ start: "06:00", end: "16:00", stepMins: 30 });
    return all.filter((t) => !booked.has(t));
  }, [bookedMap, approveDate]);

  /* =========================================================
   * UI
   * ========================================================= */
  return (
    <div className="patient-dashboard-content">
      <header className="page-header no-print">
        <div className="page-header-main">
          <h1 className="page-title">Admin Dashboard</h1>
          <p className="page-subtitle">Manage appointments, patients, companies, and tools.</p>
        </div>
        <div className="page-actions" />
      </header>

      {topbarActionsEl
        ? createPortal(
            <NotificationBell notifications={adminNotifs} loading={false} onMarkAllRead={() => {}} />,
            topbarActionsEl
          )
        : null}

      <div>
        {msg && <p style={{ marginTop: 0 }}>{msg}</p>}

          {/* ===================== APPOINTMENTS TAB ===================== */}
        {tab === "appointments" && (
            <>
          {/* Manual Notification */}
          <div className="card" style={{ marginTop: 12 }}>
            <h4 style={{ marginTop: 0 }}>Send Notification (Specific Patient)</h4>

            <div
              style={{
                marginTop: 8,
                display: "grid",
                gridTemplateColumns: "minmax(260px, 1fr) minmax(200px, 1fr)",
                gap: 10,
              }}
            >
              <input
                placeholder="Patient ID (uuid)"
                value={notifyPatientId}
                onChange={(e) => setNotifyPatientId(e.target.value)}
                style={{ width: "100%" }}
              />
              <input
                placeholder="Title"
                value={notifyTitle}
                onChange={(e) => setNotifyTitle(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>

            <textarea
              placeholder="Body (optional)"
              value={notifyBody}
              onChange={(e) => setNotifyBody(e.target.value)}
              rows={3}
              style={{ width: "100%", marginTop: 10 }}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
              <button onClick={sendManualNotification}>Send</button>
            </div>
          </div>

          {/* Filters */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "auto auto minmax(260px, 1fr)",
              gap: 10,
              marginTop: 12,
              alignItems: "center",
            }}
          >
            <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: "100%" }}>
              <option value="inbox">Inbox (Pending only)</option>
              <option value="all">All (history)</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="awaiting_forms">Awaiting Forms</option>
              <option value="ready_for_triage">Ready for Triage</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
              <option value="released">Released</option>
            </select>

            <input
              placeholder="Search (name, type, status, patient_id, date...)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: "100%" }}
            />
          </div>

          {/* Table */}
          <div style={{ marginTop: 14, overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Patient Name</th>
                  <th>Type</th>
                  <th>Preferred Date</th>
                  <th>Scheduled</th>
                  <th>Workflow</th>
                  <th>Rejection Reason</th>
                  <th>Patient ID</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredAppointments.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ opacity: 0.7 }}>
                      No appointments found.
                    </td>
                  </tr>
                ) : (
                  filteredAppointments.map((a) => {
                    const ws = toLower(a.workflow_status || a.status);
                    return (
                      <tr key={a.id}>
                        <td>
                          <b>{patientNameFromId(a.patient_id)}</b>
                        </td>
                        <td>{a.appointment_type}</td>
                        <td>{fmtDate(a.preferred_date)}</td>
                        <td>{fmtDateTime(a.scheduled_at)}</td>
                        <td>
                          <b>{ws || "—"}</b>
                        </td>
                        <td>{ws === "rejected" ? a.rejection_reason || "—" : "—"}</td>
                        <td style={{ fontFamily: "monospace", fontSize: 12 }}>{a.patient_id}</td>
                        <td>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button
                              className="btn btn-approve"
                              onClick={() => openApproveModal(a)}
                              disabled={ws !== "pending"}
                              title={ws !== "pending" ? "Only pending appointments can be approved." : ""}
                            >
                              Approve + Schedule
                            </button>

                            <button
                              className="btn btn-reject"
                              onClick={() => openRejectModal(a)}
                              disabled={ws !== "pending"}
                              title={ws !== "pending" ? "Only pending appointments can be rejected." : ""}
                            >
                              Reject
                            </button>

                            <button className="btn" onClick={() => quickFillPatientId(a.patient_id)}>
                              Notify
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
            </>
        )}

      {/* ===================== PATIENTS TAB ===================== */}
        {tab === "patients" && (
        <div className="card" style={{ marginTop: 12 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto",
              gap: 10,
              alignItems: "start",
            }}
          >
            <div>
              <h4 style={{ margin: 0 }}>Patients Summary</h4>
              <p style={{ margin: "6px 0 0", opacity: 0.75 }}>
                Pulled from <b>admin_patient_summary</b> (profile + latest appointment + latest vitals/labs/xray).
              </p>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button onClick={exportPatientsCSV} disabled={patientsLoading || filteredPatients.length === 0}>
                Export CSV
              </button>
            </div>
          </div>

          {/* Search */}
          <div
            style={{
              marginTop: 12,
              display: "grid",
              gridTemplateColumns: "minmax(260px, 1fr) auto",
              gap: 10,
              alignItems: "center",
            }}
          >
            <input
              placeholder="Search patients (name, id, contact, address, status...)"
              value={patientsSearch}
              onChange={(e) => setPatientsSearch(e.target.value)}
              style={{ width: "100%" }}
            />
            <div style={{ fontSize: 12, opacity: 0.75 }}>
              Showing <b>{filteredPatients.length}</b> / {patients.length}
            </div>
          </div>

          {patientsMsg && <p style={{ marginTop: 10 }}>{patientsMsg}</p>}

          <div style={{ marginTop: 12, overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Contact</th>
                  <th>Sex / Age</th>
                  <th>Latest Appointment</th>
                  <th>Vitals</th>
                  <th>Labs</th>
                  <th>X-ray</th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ opacity: 0.7 }}>
                      No patient rows found.
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((p) => (
                    <tr
                      key={p.patient_id}
                      style={{ cursor: "pointer" }}
                      onClick={() => openPatientDrawer(p)}
                      title="Click to open patient details"
                    >
                      <td>
                        <b>{p.full_name || patientNameFromId(p.patient_id)}</b>
                        <div style={{ fontSize: 12, opacity: 0.7, fontFamily: "monospace" }}>{p.patient_id}</div>
                      </td>

                      <td>
                        <div style={{ fontSize: 13 }}>{p.contact_no || "—"}</div>
                        <div style={{ fontSize: 12, opacity: 0.7 }}>{p.address || "—"}</div>
                      </td>

                      <td>
                        <div style={{ fontSize: 13 }}>
                          {(p.gender || "—")} • {(p.age ?? "—")}
                        </div>
                        <div style={{ fontSize: 12, opacity: 0.7 }}>{p.civil_status || "—"}</div>
                      </td>

                      <td>
                        <div style={{ fontSize: 13 }}>
                          <b>{p.appointment_type || "—"}</b> • {fmtDate(p.preferred_date)}
                        </div>
                        <div style={{ fontSize: 12, opacity: 0.7 }}>
                          Status: <b>{p.appointment_status || "—"}</b>
                        </div>
                      </td>

                      <td style={{ fontSize: 13 }}>
                        {p.vitals_created_at || p.recorded_at ? (
                          <>
                            <div>
                              BP:{" "}
                              <b>
                                {p.systolic ?? "—"}/{p.diastolic ?? "—"}
                              </b>
                            </div>
                            <div>
                              HR: <b>{p.heart_rate ?? "—"}</b> • Temp: <b>{p.temperature_c ?? "—"}</b>
                            </div>
                            <div style={{ opacity: 0.75, fontSize: 12 }}>
                              H/W: {p.height_cm ?? "—"} / {p.weight_kg ?? "—"}
                            </div>
                          </>
                        ) : (
                          <span style={{ opacity: 0.7 }}>—</span>
                        )}
                      </td>

                      <td style={{ fontSize: 13 }}>
                        {p.lab_recorded_at ? (
                          <>
                            <div>
                              Blood typing: <b>{p.blood_typing ?? "—"}</b>
                            </div>
                            <div>
                              CBC platelet: <b>{p.cbc_platelet ?? "—"}</b>
                            </div>
                            <div style={{ opacity: 0.75, fontSize: 12 }}>Updated: {fmtDateTime(p.lab_recorded_at)}</div>
                          </>
                        ) : (
                          <span style={{ opacity: 0.7 }}>—</span>
                        )}
                      </td>

                      <td style={{ fontSize: 13 }}>
                        {p.xray_exam_date || p.xray_status ? (
                          <>
                            <div>
                              Status: <b>{p.xray_status ?? "—"}</b>
                            </div>
                            <div>
                              Case: <b>{p.xray_case_no ?? "—"}</b>
                            </div>
                            <div style={{ opacity: 0.75, fontSize: 12 }}>Exam: {fmtDate(p.xray_exam_date)}</div>
                          </>
                        ) : (
                          <span style={{ opacity: 0.7 }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <p style={{ marginTop: 10, opacity: 0.7, fontSize: 12 }}>
              Tip: Click a patient row to open the details drawer (full vitals/labs/x-ray fields from the summary view).
            </p>
          </div>
        </div>
        )}

      {/* ===================== COMPANIES TAB ===================== */}
        {tab === "companies" && (
      <>
        {!selectedCompany ? (
          <AdminCompanies onSelectCompany={(c) => setSelectedCompany(c)} />
        ) : (
          <AdminCompanyDetail
            company={selectedCompany}
            onBack={() => setSelectedCompany(null)}
          />
        )}
      </>
        )}


      {/* ===================== ADMIN TOOLS TAB ===================== */}
        {tab === "tools" && (
        <>
          <div className="card" style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h4 style={{ margin: 0 }}>Audit Trail (Latest 100)</h4>
            </div>

            <div style={{ marginTop: 10, overflowX: "auto" }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Actor Role</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Patient Name</th>
                    <th>Patient</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ opacity: 0.7 }}>
                        No logs yet.
                      </td>
                    </tr>
                  ) : (
                    logs.map((x) => (
                      <tr key={x.id}>
                        <td>{fmtDateTime(x.created_at)}</td>
                        <td>
                          <b>{x.actor_role}</b>
                        </td>
                        <td>{x.action}</td>
                        <td>{x.entity_type}</td>
                        <td>
                          <b>{x.patient_id ? patientNameFromId(x.patient_id) : "—"}</b>
                        </td>
                        <td style={{ fontFamily: "monospace", fontSize: 12 }}>{x.patient_id || "—"}</td>
                        <td style={{ fontFamily: "monospace", fontSize: 12, maxWidth: 380, whiteSpace: "pre-wrap" }}>
                          {JSON.stringify(x.details)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
        )}

        {tab === "settings" && (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="card">
                <h4 style={{ marginTop: 0 }}>Staff Accounts</h4>
                <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 0.6fr 0.6fr auto", gap: 10 }}>
                  <input
                    className="input"
                    placeholder="Full name"
                    value={staffForm.full_name}
                    onChange={(e) => setStaffForm((s) => ({ ...s, full_name: e.target.value }))}
                  />
                  <input
                    className="input"
                    placeholder="Email"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm((s) => ({ ...s, email: e.target.value }))}
                  />
                  <select
                    className="input"
                    value={staffForm.role}
                    onChange={(e) => setStaffForm((s) => ({ ...s, role: e.target.value }))}
                  >
                    <option value="nurse">Nurse</option>
                    <option value="doctor">Doctor</option>
                    <option value="lab">Lab</option>
                    <option value="radiologist">Radiologist</option>
                    <option value="cashier">Cashier</option>
                    <option value="admin">Admin</option>
                  </select>
                  <select
                    className="input"
                    value={staffForm.status}
                    onChange={(e) => setStaffForm((s) => ({ ...s, status: e.target.value }))}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                  <button className="btn btn-primary" onClick={addStaff} type="button">
                    Add Staff
                  </button>
                </div>

                <div style={{ marginTop: 12, overflowX: "auto" }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Created</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {staffList.length === 0 ? (
                        <tr>
                          <td colSpan="6" style={{ opacity: 0.7 }}>
                            No staff accounts yet.
                          </td>
                        </tr>
                      ) : (
                        staffList.map((s) => (
                          <tr key={s.id}>
                            <td>{s.full_name}</td>
                            <td>{s.email}</td>
                            <td>{s.role}</td>
                            <td>{s.status}</td>
                            <td>{fmtDateTime(s.created_at)}</td>
                            <td style={{ textAlign: "right" }}>
                              <button className="btn" onClick={() => removeStaff(s.id)}>
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card">
                <h4 style={{ marginTop: 0 }}>Admin Settings</h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(200px, 1fr))", gap: 12 }}>
                  <label>
                    Default slot capacity
                    <input className="input" placeholder="e.g. 10" />
                  </label>
                  <label>
                    Clinic contact email
                    <input className="input" placeholder="clinic@example.com" />
                  </label>
                </div>
                <button className="btn btn-primary" style={{ marginTop: 12 }}>
                  Save Settings
                </button>
              </div>
            </div>
        )}
      </div>

      {/* ===================== APPROVE MODAL ===================== */}
      <Modal
        open={approveOpen}
        title="Approve Appointment"
        onClose={closeApproveModal}
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
            <button className="btn" onClick={closeApproveModal}>
              Cancel
            </button>
            <button className="btn btn-approve" onClick={confirmApproveFromModal}>
              Approve
            </button>
          </div>
        }
      >
        {!approveAppt ? null : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "start" }}>
            {/* Left */}
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 800, marginBottom: 10 }}>Appointment Details</div>

              <div style={{ fontSize: 13, opacity: 0.9, lineHeight: 1.6 }}>
                <div>
                  Patient: <b>{patientNameFromId(approveAppt.patient_id)}</b>
                </div>
                <div style={{ fontSize: 12, opacity: 0.7, fontFamily: "monospace" }}>{approveAppt.patient_id}</div>
                <div>
                  Type: <b>{approveAppt.appointment_type}</b>
                </div>
                <div>
                  Preferred Date: <b>{fmtDate(approveAppt.preferred_date)}</b>
                </div>
              </div>

              <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 10 }}>
                <input
                  id="usepref"
                  type="checkbox"
                  checked={usePreferredDate}
                  onChange={(e) => setUsePreferredDate(e.target.checked)}
                />
                <label htmlFor="usepref" style={{ cursor: "pointer", fontSize: 13, opacity: 0.9 }}>
                  Use patient preferred date
                </label>
              </div>

              <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>Final Schedule Date</div>
                  <input
                    type="date"
                    value={approveDate}
                    onChange={(e) => setApproveDate(e.target.value)}
                    disabled={usePreferredDate}
                    style={{ width: "100%" }}
                    title={usePreferredDate ? "Turn off 'Use patient preferred date' to change date." : ""}
                  />
                </div>

                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>Final Schedule Time</div>
                  <input
                    type="time"
                    value={approveTime}
                    onChange={(e) => setApproveTime(e.target.value)}
                    min="06:00"
                    max="16:00"
                    step="1800"
                    style={{ width: "100%" }}
                  />
                </div>
              </div>

              <div style={{ marginTop: 12, fontSize: 12, opacity: 0.7, lineHeight: 1.4 }}>
                Clinic hours: Monday–Saturday <b>6:00 AM – 4:00 PM</b>. Sunday is closed.
              </div>

              {availabilityMsg ? <div style={{ marginTop: 10, fontSize: 13 }}>{availabilityMsg}</div> : null}
              {availabilityLoading ? (
                <div style={{ marginTop: 10, fontSize: 13, opacity: 0.85 }}>Loading availability…</div>
              ) : null}
            </div>

            {/* Right */}
            <div style={{ display: "grid", gap: 12 }}>
              <AvailabilityCalendar
                monthCursor={monthCursor}
                onMonthChange={setMonthCursor}
                selectedDateKey={approveDate}
                onSelectDateKey={(key) => {
                  if (!usePreferredDate) setApproveDate(key);
                }}
                bookedMap={bookedMap}
              />

              <div className="card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div style={{ fontWeight: 800 }}>
                    Availability for <span style={{ opacity: 0.85 }}>{approveDate || "—"}</span>
                  </div>
                </div>

                <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>Booked times</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {selectedBookedTimes.length === 0 ? (
                        <span style={{ opacity: 0.7, fontSize: 13 }}>None</span>
                      ) : (
                        selectedBookedTimes.map((t) => (
                          <span
                            key={t}
                            style={{
                              fontSize: 12,
                              padding: "4px 10px",
                              borderRadius: 999,
                              border: "1px solid rgba(148,163,184,0.25)",
                              background: "rgba(148,163,184,0.14)",
                            }}
                          >
                            {t}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>Suggested available times</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, maxHeight: 140, overflow: "auto" }}>
                      {suggestedFreeTimes.length === 0 ? (
                        <span style={{ opacity: 0.7, fontSize: 13 }}>No slots found</span>
                      ) : (
                        suggestedFreeTimes.slice(0, 20).map((t) => (
                          <button
                            key={t}
                            className="btn"
                            onClick={() => setApproveTime(t)}
                            style={{
                              padding: "6px 10px",
                              borderRadius: 999,
                              opacity: approveTime === t ? 1 : 0.85,
                            }}
                            title="Click to set time"
                          >
                            {t}
                          </button>
                        ))
                      )}
                    </div>

                    <div style={{ marginTop: 8, fontSize: 12, opacity: 0.65 }}>Showing up to 20 suggestions.</div>
                  </div>
                </div>

                <div style={{ marginTop: 12, fontSize: 12, opacity: 0.7 }}>
                  Final schedule will be saved as <b>scheduled_at</b> and used by downstream steps.
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== REJECT MODAL ===================== */}
      <Modal
        open={rejectOpen}
        title="Reject Appointment"
        onClose={closeRejectModal}
        width="min(560px, 96vw)"
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button className="btn" onClick={closeRejectModal}>
              Cancel
            </button>
            <button className="btn btn-reject" onClick={confirmRejectFromModal}>
              Reject
            </button>
          </div>
        }
      >
        {!rejectAppt ? null : (
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 13, opacity: 0.9, lineHeight: 1.6 }}>
              <div>
                Patient: <b>{patientNameFromId(rejectAppt.patient_id)}</b>
              </div>
              <div>
                Type: <b>{rejectAppt.appointment_type}</b> • Preferred: <b>{fmtDate(rejectAppt.preferred_date)}</b>
              </div>
            </div>

            <div style={{ marginTop: 12, display: "grid", gap: 6 }}>
              <div style={{ fontSize: 12, opacity: 0.75 }}>Reason</div>

              <select value={rejectPreset} onChange={(e) => setRejectPreset(e.target.value)} style={{ width: "100%" }}>
                <option>No available slot</option>
                <option>Clinic closed / Holiday</option>
                <option>Missing requirements / incomplete details</option>
                <option>Doctor unavailable</option>
                <option>Duplicate booking</option>
                <option>Other</option>
              </select>

              {rejectPreset === "Other" && (
                <textarea
                  rows={3}
                  value={rejectCustom}
                  onChange={(e) => setRejectCustom(e.target.value)}
                  placeholder="Type the reason..."
                  style={{ width: "100%" }}
                />
              )}

              {rejectError ? (
                <div style={{ marginTop: 6, fontSize: 13, color: "rgba(248,113,113,0.95)" }}>{rejectError}</div>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== PATIENT DETAILS DRAWER ===================== */}
      <Drawer
        open={patientDrawerOpen}
        title={selectedPatient ? (selectedPatient.full_name || patientNameFromId(selectedPatient.patient_id)) : "Patient Details"}
        onClose={closePatientDrawer}
      >
        {!selectedPatient ? (
          <div style={{ opacity: 0.75 }}>No patient selected.</div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                className="btn btn-approve"
                onClick={() => {
                  setEditPatientOpen(true);
                }}
              >
                Edit
              </button>

              <button className="btn btn-reject" onClick={() => deletePatient(selectedPatient)}>
                Delete
              </button>

              <button
                className="btn"
                onClick={() => {
                  quickFillPatientId(selectedPatient.patient_id);
                  navigate("/admin/appointments");
                  setMsg("Patient ID copied to notification form. You can send a clinic update.");
                }}
              >
                Notify
              </button>
            </div>

            <Section title="Identity">
              <Field label="Patient ID" value={selectedPatient.patient_id} mono />
              <Field label="Full Name" value={selectedPatient.full_name || patientNameFromId(selectedPatient.patient_id)} />
              <Field label="Contact No" value={selectedPatient.contact_no || "—"} />
              <Field label="Address" value={selectedPatient.address || "—"} />
              <Field label="Gender" value={selectedPatient.gender || "—"} />
              <Field label="Age" value={selectedPatient.age ?? "—"} />
              <Field label="Civil Status" value={selectedPatient.civil_status || "—"} />
            </Section>

            <Section title="Latest Appointment">
              <Field label="Type" value={selectedPatient.appointment_type || "—"} />
              <Field label="Preferred Date" value={fmtDate(selectedPatient.preferred_date)} />
              <Field label="Status" value={selectedPatient.appointment_status || "—"} />
              <Field label="Created" value={fmtDateTime(selectedPatient.appointment_created_at)} />
            </Section>

            <Section title="Vitals">
              <Field label="Recorded" value={fmtDateTime(selectedPatient.vitals_created_at || selectedPatient.recorded_at)} />
              <Field label="Blood Pressure" value={`${selectedPatient.systolic ?? "—"}/${selectedPatient.diastolic ?? "—"}`} />
              <Field label="Heart Rate" value={selectedPatient.heart_rate ?? "—"} />
              <Field label="Temperature (°C)" value={selectedPatient.temperature_c ?? "—"} />
              <Field label="Height (cm)" value={selectedPatient.height_cm ?? "—"} />
              <Field label="Weight (kg)" value={selectedPatient.weight_kg ?? "—"} />
            </Section>

            <Section title="Labs">
              <Field label="Recorded" value={fmtDateTime(selectedPatient.lab_recorded_at)} />
              <Field label="Blood Typing" value={selectedPatient.blood_typing ?? "—"} />
              <Field label="CBC Platelet" value={selectedPatient.cbc_platelet ?? "—"} />
              {/* Add more lab fields if your view provides them */}
            </Section>

            <Section title="X-ray">
              <Field label="Status" value={selectedPatient.xray_status ?? "—"} />
              <Field label="Case No" value={selectedPatient.xray_case_no ?? "—"} />
              <Field label="Exam Date" value={fmtDate(selectedPatient.xray_exam_date)} />
              {/* Add more xray fields if your view provides them */}
            </Section>

            <div style={{ marginTop: 14, fontSize: 12, opacity: 0.7 }}>
              This drawer shows fields from <b>admin_patient_summary</b>. If you want “full history” (all vitals/labs/xray
              records), tell me your table names and I’ll load those lists here too.
            </div>
          </>
        )}
      </Drawer>

      {/* ===================== EDIT PATIENT MODAL ===================== */}
      <PatientEditModal
        open={editPatientOpen}
        onClose={() => setEditPatientOpen(false)}
        patientRow={selectedPatient}
        onSave={async () => {
          await loadPatients();
          // refresh selection to updated row
          const updated = (patients || []).find((x) => x.patient_id === selectedPatient?.patient_id);
          if (updated) setSelectedPatient(updated);
        }}
      />
    </div>
  );
}
