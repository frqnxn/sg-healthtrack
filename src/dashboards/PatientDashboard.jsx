// src/dashboards/PatientDashboard.jsx
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../lib/supabase";
import PatientProfile from "../pages/PatientProfile";
import NotificationBell from "../components/NotificationBell";
import { generateMedicalReportPdf } from "../utils/generateMedicalReportPdf";


/* ---------- UI helpers (minimal + modern) ---------- */
function Badge({ status }) {
  const s = (status || "pending").toLowerCase();
  const label = s === "completed" ? "Completed" : s === "in_progress" ? "In Progress" : "Pending";

  const bg =
    s === "completed"
      ? "rgba(34,197,94,0.18)"
      : s === "in_progress"
      ? "rgba(234,179,8,0.18)"
      : "rgba(148,163,184,0.14)";

  const border =
    s === "completed"
      ? "rgba(34,197,94,0.35)"
      : s === "in_progress"
      ? "rgba(234,179,8,0.35)"
      : "rgba(148,163,184,0.25)";

  const color =
    s === "completed"
      ? "rgba(34,197,94,0.95)"
      : s === "in_progress"
      ? "rgba(234,179,8,0.95)"
      : "rgba(148,163,184,0.95)";

  return (
    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        border: `1px solid ${border}`,
        background: bg,
        color,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}

function StepCard({ number, title, status, subtitle, actions = [] }) {
  return (
    <div className="card" style={{ padding: 14, borderRadius: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              display: "grid",
              placeItems: "center",
              background: "rgba(13,180,170,0.1)",
              border: "1px solid rgba(13,180,170,0.25)",
              fontWeight: 700,
              color: "#0f172a",
            }}
          >
            {number}
          </div>

          <div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <b style={{ fontSize: 14 }}>{title}</b>
              <Badge status={status} />
            </div>
            {subtitle && (
              <div style={{ marginTop: 6, opacity: 0.8, fontSize: 13, lineHeight: 1.5 }}>
                {subtitle}
              </div>
            )}
          </div>
        </div>
      </div>

      {actions.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 13, opacity: 0.75, marginBottom: 8 }}>Required Actions:</div>
          <div style={{ display: "grid", gap: 6 }}>
            {actions.map((a, idx) => (
              <div key={idx} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ opacity: a.done ? 1 : 0.5 }}>{a.done ? "✅" : "⭕"}</span>
                <span style={{ opacity: a.done ? 0.9 : 0.75, fontSize: 13 }}>{a.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Health Progress Dashboard (vitals trends) ---------- */
function trendLabel(current, previous, formatter = (v) => String(v)) {
  if (current == null || previous == null || current === "" || previous === "") return null;
  const a = Number(current);
  const b = Number(previous);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const d = a - b;
  if (d === 0) return "—";
  const sign = d > 0 ? "↑" : "↓";
  return `${sign} ${formatter(Math.abs(d))}`;
}

function HealthProgressDashboard({ vitals }) {
  const list = vitals || [];
  const latest = list[0] || null;
  const previous = list[1] || null;

  const metrics = [
    {
      key: "height_cm",
      label: "Height",
      unit: "cm",
      formatter: (v) => (v != null && v !== "" ? `${v} cm` : "—"),
      trend: trendLabel(latest?.height_cm, previous?.height_cm, (d) => `${d} cm`),
    },
    {
      key: "weight_kg",
      label: "Weight",
      unit: "kg",
      formatter: (v) => (v != null && v !== "" ? `${v} kg` : "—"),
      trend: trendLabel(latest?.weight_kg, previous?.weight_kg, (d) => `${d} kg`),
    },
    {
      key: "bp",
      label: "Blood Pressure",
      unit: "mmHg",
      formatter: () =>
        latest?.systolic != null || latest?.diastolic != null
          ? `${latest?.systolic ?? "—"}/${latest?.diastolic ?? "—"}`
          : "—",
      trend:
        previous?.systolic != null && latest?.systolic != null
          ? trendLabel(latest.systolic, previous.systolic, (d) => `${d} mmHg`)
          : null,
    },
    {
      key: "temperature_c",
      label: "Temperature",
      unit: "°C",
      formatter: (v) => (v != null && v !== "" ? `${v} °C` : "—"),
      trend: trendLabel(latest?.temperature_c, previous?.temperature_c, (d) => `${d} °C`),
    },
    {
      key: "heart_rate",
      label: "Heart Rate",
      unit: "bpm",
      formatter: (v) => (v != null && v !== "" ? `${v} bpm` : "—"),
      trend: trendLabel(latest?.heart_rate, previous?.heart_rate, (d) => `${d}`),
    },
  ];

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h4 style={{ marginTop: 0, marginBottom: 4 }}>Health Progress Dashboard</h4>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
        Your vitals over time. Trend vs previous reading.
      </p>

      {list.length === 0 ? (
        <div className="clinic-empty" style={{ padding: 24 }}>
          <strong>No vitals yet</strong>
          Vitals will appear here after your nurse records them during an appointment.
        </div>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
              gap: 12,
              marginTop: 14,
            }}
          >
            {metrics.map((m) => (
              <div
                key={m.key}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  border: "1px solid rgba(15,23,42,0.10)",
                  background: "rgba(255,255,255,0.6)",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.8, marginBottom: 4 }}>
                  {m.label}
                </div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>
                  {m.key === "bp"
                    ? m.formatter()
                    : m.formatter(latest?.[m.key])}
                </div>
                {m.trend && (
                  <div style={{ fontSize: 11, opacity: 0.75, marginTop: 4 }}>
                    vs last: {m.trend}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 16, overflowX: "auto" }}>
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.8, marginBottom: 8 }}>
              Recent readings
            </div>
            <table className="clinic-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Height (cm)</th>
                  <th>Weight (kg)</th>
                  <th>BP</th>
                  <th>Temp (°C)</th>
                  <th>HR</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, 10).map((v) => (
                  <tr key={v.id}>
                    <td>{v.recorded_at ? new Date(v.recorded_at).toLocaleDateString() : "—"}</td>
                    <td>{v.height_cm != null ? v.height_cm : "—"}</td>
                    <td>{v.weight_kg != null ? v.weight_kg : "—"}</td>
                    <td>
                      {v.systolic != null || v.diastolic != null
                        ? `${v.systolic ?? "—"}/${v.diastolic ?? "—"}`
                        : "—"}
                    </td>
                    <td>{v.temperature_c != null ? v.temperature_c : "—"}</td>
                    <td>{v.heart_rate != null ? v.heart_rate : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- ✅ REQUIREMENTS NORMALIZER (MATCHES YOUR DB COLUMNS) ---------- */
function normalizeRequirements(row) {
  const r = row || {};

  // LAB (new clinic list)
  const req_cbc_platelet = typeof r.lab_cbc_platelet === "boolean" ? r.lab_cbc_platelet : null;
  const req_blood_typing = typeof r.lab_blood_typing === "boolean" ? r.lab_blood_typing : null;

  const req_uric_acid = typeof r.lab_uric_acid === "boolean" ? r.lab_uric_acid : null;
  const req_cholesterol = typeof r.lab_cholesterol === "boolean" ? r.lab_cholesterol : null;
  const req_glucose = typeof r.lab_glucose === "boolean" ? r.lab_glucose : null;
  const req_bun = typeof r.lab_bun === "boolean" ? r.lab_bun : null;
  const req_creatinine = typeof r.lab_creatinine === "boolean" ? r.lab_creatinine : null;

  const req_urinalysis = typeof r.lab_urinalysis === "boolean" ? r.lab_urinalysis : null;
  const req_fecalysis = typeof r.lab_fecalysis === "boolean" ? r.lab_fecalysis : null;
  const req_pregnancy_test =
    typeof r.lab_pregnancy_test === "boolean" ? r.lab_pregnancy_test : null;

  const req_hbsag = typeof r.lab_hbsag === "boolean" ? r.lab_hbsag : null;

  // XRAY
  const req_chest_xray = typeof r.xray_chest === "boolean" ? r.xray_chest : null;

  // needs_lab / needs_xray
  const needs_lab =
    typeof r.needs_lab === "boolean"
      ? r.needs_lab
      : [
          req_cbc_platelet,
          req_blood_typing,
          req_uric_acid,
          req_cholesterol,
          req_glucose,
          req_bun,
          req_creatinine,
          req_urinalysis,
          req_fecalysis,
          req_pregnancy_test,
          req_hbsag,
        ].some((v) => v === true);

  const needs_xray =
    typeof r.needs_xray === "boolean" ? r.needs_xray : req_chest_xray === true;

  // "submitted" only when ALL booleans exist (not null)
  const formSubmitted =
    typeof needs_lab === "boolean" &&
    typeof needs_xray === "boolean" &&
    [
      req_cbc_platelet,
      req_blood_typing,
      req_uric_acid,
      req_cholesterol,
      req_glucose,
      req_bun,
      req_creatinine,
      req_urinalysis,
      req_fecalysis,
      req_pregnancy_test,
      req_hbsag,
      req_chest_xray,
    ].every((v) => typeof v === "boolean");

  return {
    formSubmitted,
    needs_lab,
    needs_xray,

    // expose all req flags
    req_cbc_platelet,
    req_blood_typing,
    req_uric_acid,
    req_cholesterol,
    req_glucose,
    req_bun,
    req_creatinine,
    req_urinalysis,
    req_fecalysis,
    req_pregnancy_test,
    req_hbsag,
    req_chest_xray,

    others_text: r.lab_others_text || "",
  };
}

/* ---------- ✅ Form Slip UI (patient fills this) ---------- */
function FormSlipCard({ appointment, draft, setDraft, saving, onSave, submitted }) {
  if (!appointment) return null;

  const pill = (text, ok) => (
    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        border: `1px solid ${ok ? "rgba(34,197,94,0.30)" : "rgba(234,179,8,0.30)"}`,
        background: ok ? "rgba(34,197,94,0.12)" : "rgba(234,179,8,0.12)",
        color: ok ? "rgba(34,197,94,0.95)" : "rgba(234,179,8,0.95)",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </span>
  );

  const Section = ({ title, children }) => (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 800, opacity: 0.9 }}>{title}</div>
      <div style={{ marginTop: 8, display: "grid", gap: 8 }}>{children}</div>
    </div>
  );

  const Check = ({ k, label }) => (
    <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
      <input
        type="checkbox"
        checked={!!draft[k]}
        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.checked }))}
      />
      <span style={{ opacity: 0.9 }}>{label}</span>
    </label>
  );

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <b style={{ fontSize: 16 }}>Form Slip</b>
            {submitted ? pill("Submitted", true) : pill("Pending Submission", false)}
          </div>

          <div style={{ marginTop: 6, opacity: 0.8, fontSize: 13, lineHeight: 1.4 }}>
            Fill this up after your appointment is approved. Your Medical Process will show the
            required lab and x-ray steps based on what you select here.
          </div>

          <div style={{ marginTop: 8, opacity: 0.8, fontSize: 13 }}>
            Appointment: <b>{appointment.appointment_type}</b> &nbsp;•&nbsp; Date:{" "}
            <b>{appointment.preferred_date}</b>
          </div>
        </div>
      </div>

      <div
        style={{
          marginTop: 12,
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(260px, 1fr))",
          gap: 12,
        }}
      >
        {/* LABORATORY REQUEST FORM */}
        <div
          style={{
            padding: 12,
            borderRadius: 14,
            background: "rgba(13,180,170,0.04)",
            border: "1px solid rgba(15,23,42,0.10)",
          }}
        >
          <b>Laboratory Request Form</b>

          <Section title="HEMATOLOGY">
            <Check k="lab_cbc_platelet" label="CBC & Platelet" />
          </Section>

          <Section title="BLOOD BANKING">
            <Check k="lab_blood_typing" label="Blood Typing" />
          </Section>

          <Section title="CLINICAL CHEMISTRY">
            <Check k="lab_uric_acid" label="Uric Acid" />
            <Check k="lab_cholesterol" label="Cholesterol" />
            <Check k="lab_glucose" label="Glucose" />
            <Check k="lab_bun" label="BUN" />
            <Check k="lab_creatinine" label="Creatinine" />
          </Section>

          <Section title="CLINICAL MICROSCOPY">
            <Check k="lab_urinalysis" label="Urinalysis" />
            <Check k="lab_fecalysis" label="Fecalysis" />
            <Check k="lab_pregnancy_test" label="Pregnancy Test" />
          </Section>

          <Section title="IMMUNO / SEROLOGY">
            <Check k="lab_hbsag" label="HBsAg" />
          </Section>

          <Section title="OTHERS">
            <input
              type="text"
              value={draft.lab_others_text || ""}
              placeholder="Specify other tests"
              onChange={(e) => setDraft((d) => ({ ...d, lab_others_text: e.target.value }))}
              className="input"
              style={{ maxWidth: "100%" }}
            />
          </Section>
        </div>

        {/* X-RAY SLIP */}
        <div
          style={{
            padding: 12,
            borderRadius: 14,
            background: "rgba(13,180,170,0.04)",
            border: "1px solid rgba(15,23,42,0.10)",
          }}
        >
          <b>X-ray Slip</b>

          <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
            <Check k="xray_chest" label="Chest X-ray" />
          </div>

          <div style={{ marginTop: 10, fontSize: 12, opacity: 0.75, lineHeight: 1.4 }}>
            Note: If you suspect that you are pregnant, inform the x-ray tech, and do a pregnancy
            test first.
          </div>
        </div>
      </div>

      <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button onClick={onSave} disabled={saving}>
          {saving ? "Saving..." : submitted ? "Update Form Slip" : "Submit Form Slip"}
        </button>
        <div style={{ opacity: 0.75, fontSize: 13, alignSelf: "center" }}>
          Tip: You can update this later if needed.
        </div>
      </div>
    </div>
  );
}

/* ---------- ✅ appointment lock logic (no new booking until released) ---------- */
function isReleasedByStatus(status) {
  const s = String(status || "").toLowerCase();
  return s === "released" || s === "done" || s === "completed";
}
function isNonBlockingStatus(status) {
  const s = String(status || "").toLowerCase();
  return s === "rejected" || s === "cancelled" || s === "canceled";
}
function isReleasedBySteps(stepsRow) {
  const s = String(stepsRow?.release_status || "").toLowerCase();
  return s === "completed";
}
function canDownloadReport(stepsRow) {
  return String(stepsRow?.release_status || "").toLowerCase() === "completed";
}


export default function PatientDashboard({ session, page = "dashboard" }) {
  const patientId = session?.user?.id;
  const [profile, setProfile] = useState(null);

  function patientName() {
    const n = profile?.full_name?.trim();
    return n ? n : session?.user?.email || "—";
  }

  // request appointment
  const [type, setType] = useState("pre-employment");
  const [preferredDate, setPreferredDate] = useState("");

  // data
  const [appointments, setAppointments] = useState([]);
  const [vitals, setVitals] = useState([]);
  const [labs, setLabs] = useState([]);
  const [payments, setPayments] = useState([]);

  // medical process tables
  const [activeApprovedAppt, setActiveApprovedAppt] = useState(null);
  const [stepsRow, setStepsRow] = useState(null);
  const [reqRow, setReqRow] = useState(null);

  // ✅ booking lock state
  const [latestAppt, setLatestAppt] = useState(null);
  const [latestSteps, setLatestSteps] = useState(null);
  const [canBook, setCanBook] = useState(true);
  const [bookLockReason, setBookLockReason] = useState("");

  const [settingsTab, setSettingsTab] = useState("profile"); // profile | account | security
  const [settingsMsg, setSettingsMsg] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const [newPassword, setNewPassword] = useState("");

  const [activePayment, setActivePayment] = useState(null);

  // ✅ form slip draft
  const [formDraft, setFormDraft] = useState({
  
  // computed flags
  needs_lab: false,
  needs_xray: false,

  // LAB REQUEST FORM
  lab_cbc_platelet: false,
  lab_blood_typing: false,

  lab_uric_acid: false,
  lab_cholesterol: false,
  lab_glucose: false,
  lab_bun: false,
  lab_creatinine: false,

  lab_urinalysis: false,
  lab_fecalysis: false,
  lab_pregnancy_test: false,

  lab_hbsag: false,
  lab_others_text: "",

  // XRAY
  xray_chest: false,
});


  const [savingForm, setSavingForm] = useState(false);

  // notifications
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [notifSupported, setNotifSupported] = useState(true);
  const [topbarActionsEl, setTopbarActionsEl] = useState(null);
  const MIN_YEAR = 2026;
  const minDate = useMemo(() => new Date(MIN_YEAR, 0, 1), [MIN_YEAR]);
  const [monthCursor, setMonthCursor] = useState(() => new Date(MIN_YEAR, 0, 1));
  const [preferredTime, setPreferredTime] = useState("");

  // ui
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const appointmentById = useMemo (() => {
    const map = new Map();
    appointments.forEach((a) => map.set(a.id, a));
    return map;
  }, [appointments]);

  const latestVitals = vitals[0] || null;
  const latestLab = labs[0] || null;
  const latestPayment = payments[0] || null;

  const DAILY_CAPACITY = 10;

  function dateOnly(value) {
    if (!value) return "";
    const s = String(value);
    if (s.includes("T")) return s.slice(0, 10);
    if (s.includes(" ")) return s.split(" ")[0];
    return s.slice(0, 10);
  }

  const bookedByDate = useMemo(() => {
    const map = new Map();
    appointments.forEach((a) => {
      const status = String(a.status || "").toLowerCase();
      if (status === "rejected" || status === "cancelled" || status === "canceled") return;
      if (!a.preferred_date) return;
      const key = dateOnly(a.preferred_date);
      if (!key) return;
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [appointments]);

  function dateKey(d) {
    return d.toISOString().slice(0, 10);
  }

  function monthLabel(d) {
    return d.toLocaleString(undefined, { month: "long", year: "numeric" });
  }

  function buildMonthDays(d) {
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const days = [];
    for (let i = 0; i < startDay; i++) days.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const current = new Date(d.getFullYear(), d.getMonth(), day);
      days.push(current < minDate ? null : current);
    }
    return days;
  }

  const monthDays = useMemo(() => buildMonthDays(monthCursor), [monthCursor]);
  const todayKey = dateKey(new Date());

  const activityItems = useMemo(() => {
    return [...appointments]
      .sort((a, b) => {
        const da = new Date(a.created_at || a.preferred_date || 0).getTime();
        const db = new Date(b.created_at || b.preferred_date || 0).getTime();
        return db - da;
      })
      .slice(0, 6);
  }, [appointments]);

  function formatPreferred(value) {
    if (!value) return "—";
    const s = String(value);
    if (s.includes("T")) {
      const dt = new Date(s);
      if (!Number.isNaN(dt.getTime())) return dt.toLocaleString();
    }
    return s;
  }


  /* ---------- Notifications ---------- */
  async function loadNotifications() {
    if (!patientId) return;

    setLoadingNotifs(true);

    const { data, error } = await supabase
      .from("notifications")
      .select("id, patient_id, title, body, created_at, read_at, is_read")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });

    if (error) {
      setNotifSupported(false);
      setNotifications([]);
      setLoadingNotifs(false);
      return;
    }

    setNotifSupported(true);
    setNotifications(data || []);
    setLoadingNotifs(false);
  }

  async function markAllAsRead() {
    setLoadingNotifs(true);

    const now = new Date().toISOString();
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: now, is_read: true })
      .eq("patient_id", patientId)
      .or("read_at.is.null,is_read.eq.false");

    if (error) {
      setMsg(`Failed to mark notifications as read: ${error.message}`);
      setLoadingNotifs(false);
      return;
    }

    await loadNotifications();
    setLoadingNotifs(false);
  }

  async function changePassword() {
    setSettingsMsg("");
    if (!newPassword || newPassword.length < 6) return setSettingsMsg("Password must be at least 6 characters.");

    setSavingSettings(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSavingSettings(false);

    if (error) return setSettingsMsg("Failed to change password: " + error.message);

    setNewPassword("");
    setSettingsMsg("Password updated successfully!");
  }

  async function logoutNow() {
    setSettingsMsg("");
    setSavingSettings(true);
    const { error } = await supabase.auth.signOut();
    setSavingSettings(false);
    if (error) return setSettingsMsg("Logout failed: " + error.message);
  }

  async function loadProfile() {
    const userId = session?.user?.id;
    if (!userId) return;

    const { data, error } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();

    if (!error) setProfile(data || null);
  }

 async function downloadReport() {
  if (!stepsRow || String(stepsRow.release_status).toLowerCase() !== "completed") {
    setMsg("Medical report is not released yet.");
    return;
  }

  const reportData = {
    generated_at: new Date().toISOString(),

    patient: {
      id: patientId,
      name: patientName(),
      email: session.user.email,
    },

    appointment: activeApprovedAppt,
    vitals: latestVitals,
    labs: latestLab,
    payment: latestPayment,
    steps: stepsRow,
  };

  try {
    const pdfBytes = await generateMedicalReportPdf(reportData);

    const blob = new Blob([pdfBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "Medical-Examination-Report.pdf";
    a.click();

    URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    setMsg("Failed to generate medical report PDF.");
  }
}



  /* ---------- Core loads ---------- */
  async function computeBookingLock(appts) {
    const list = appts || [];
    if (list.length === 0) {
      setLatestAppt(null);
      setLatestSteps(null);
      setCanBook(true);
      setBookLockReason("");
      return;
    }

    // Because you order by created_at desc, first is latest
    const latest = list[0];
    setLatestAppt(latest);

    const latestStatus = latest.status;

    // If latest is rejected/cancelled -> allow booking
    if (isNonBlockingStatus(latestStatus)) {
      setLatestSteps(null);
      setCanBook(true);
      setBookLockReason("");
      return;
    }

    // If latest appointment already has status=released -> allow booking
    if (isReleasedByStatus(latestStatus)) {
      setLatestSteps(null);
      setCanBook(true);
      setBookLockReason("");
      return;
    }

    // Otherwise check steps.release_status (if row exists)
    const steps = await supabase
      .from("appointment_steps")
      .select("appointment_id, release_status")
      .eq("appointment_id", latest.id)
      .maybeSingle();

    if (steps.error) {
      // If we cannot read steps (RLS), be safe and lock
      setLatestSteps(null);
      setCanBook(false);
      setBookLockReason(
        "You can’t book a new appointment yet because your latest medical result is not released."
      );
      return;
    }

    setLatestSteps(steps.data || null);

    if (isReleasedBySteps(steps.data)) {
      setCanBook(true);
      setBookLockReason("");
    } else {
      setCanBook(false);
      setBookLockReason(
        "You can’t book a new appointment yet because your latest medical result is not released."
      );
    }
  }

  async function loadMedicalProcessFromLatestApproved(appts) {
    const approved = (appts || []).find((x) => String(x.status || "").toLowerCase() === "approved");
    if (!approved) {
      setActiveApprovedAppt(null);
      setStepsRow(null);
      setReqRow(null);
      return;
    }

    setActiveApprovedAppt(approved);

    const steps = await supabase
      .from("appointment_steps")
      .select("*")
      .eq("appointment_id", approved.id)
      .maybeSingle();

    const req = await supabase
      .from("appointment_requirements")
      .select("*")
      .eq("appointment_id", approved.id)
      .maybeSingle();

    if (steps.error) setMsg((m) => m || `Process steps not ready: ${steps.error.message}`);
    if (req.error) setMsg((m) => m || `Requirements not ready: ${req.error.message}`);

    setStepsRow(steps.data || null);
    setReqRow(req.data || null);

    // hydrate form draft from DB (if exists)
    const r = req.data || null;

    if (r) {
      setFormDraft((prev) => ({
        ...prev,

        // NEW lab fields (safe boolean casts)
        lab_cbc_platelet: !!r.lab_cbc_platelet,
        lab_blood_typing: !!r.lab_blood_typing,

        lab_uric_acid: !!r.lab_uric_acid,
        lab_cholesterol: !!r.lab_cholesterol,
        lab_glucose: !!r.lab_glucose,
        lab_bun: !!r.lab_bun,
        lab_creatinine: !!r.lab_creatinine,

        lab_urinalysis: !!r.lab_urinalysis,
        lab_fecalysis: !!r.lab_fecalysis,
        lab_pregnancy_test: !!r.lab_pregnancy_test,

        lab_hbsag: !!r.lab_hbsag,
        lab_others_text: r.lab_others_text || "",

        // xray
        xray_chest: !!r.xray_chest,

        // keep these auto-computed later, but we can also hydrate
        needs_lab:
          typeof r.needs_lab === "boolean"
            ? r.needs_lab
            : !!(
                r.lab_cbc_platelet ||
                r.lab_blood_typing ||
                r.lab_uric_acid ||
                r.lab_cholesterol ||
                r.lab_glucose ||
                r.lab_bun ||
                r.lab_creatinine ||
                r.lab_urinalysis ||
                r.lab_fecalysis ||
                r.lab_pregnancy_test ||
                r.lab_hbsag ||
                (r.lab_others_text && r.lab_others_text.trim().length > 0)
              ),

          needs_xray: typeof r.needs_xray === "boolean" ? r.needs_xray : !!r.xray_chest,
      }));
    }
  }

  async function loadAll() {
    setLoading(true);
    setMsg("");

    const a = await supabase
      .from("appointments")
      .select("id, patient_id, appointment_type, preferred_date, status, rejection_reason, created_at")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });

    const v = await supabase
      .from("vitals")
      .select(
        "id, patient_id, appointment_id, recorded_at, height_cm, weight_kg, systolic, diastolic, heart_rate, temperature_c"
      )
      .eq("patient_id", patientId)
      .order("recorded_at", { ascending: false });

    const l = await supabase
      .from("lab_results")
      .select(
        "id, patient_id, appointment_id, recorded_at, cbc, urinalysis, fecalysis, chest_xray, remarks, approval_status, approved_at"
      )
      .eq("patient_id", patientId)
      .order("recorded_at", { ascending: false });

    const p = await supabase
      .from("payments")
      .select("id, patient_id, appointment_id, recorded_at, payment_status, or_number, amount, notes")
      .eq("patient_id", patientId)
      .order("recorded_at", { ascending: false });

    const errors = [a.error, v.error, l.error, p.error].filter(Boolean);
    if (errors.length) setMsg(errors[0].message);

    setAppointments(a.data || []);
    setVitals(v.data || []);
    setLabs(l.data || []);
    setPayments(p.data || []);

    await loadProfile();

    // booking lock
    await computeBookingLock(a.data || []);

    await loadNotifications();
    await loadMedicalProcessFromLatestApproved(a.data || []);

    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTopbarActionsEl(document.getElementById("dashboard-utility-actions"));
  }, []);

  /* ---------- Appointment request (LOCKED until released) ---------- */
  async function requestAppointment() {
    setMsg("");

    if (!canBook) {
      return setMsg(bookLockReason || "You can’t book a new appointment yet.");
    }

    if (!preferredDate) return setMsg("Please choose a preferred date.");
    if (!preferredTime) return setMsg("Please choose a preferred time.");

    const preferredDateTime = preferredTime ? `${preferredDate} ${preferredTime}` : preferredDate;
    const payload = {
      patient_id: patientId,
      appointment_type: type,
      preferred_date: preferredDateTime,
      status: "pending",
      rejection_reason: null,
    };

    const { error } = await supabase.from("appointments").insert([payload]);
    if (error) return setMsg(`Failed to request appointment: ${error.message}`);

    setMsg("Appointment requested! Status is pending.");
    setPreferredDate("");
    setPreferredTime("");
    loadAll();
  }

  /* ---------- ✅ Save Form Slip (upsert) ---------- */
  const computedDraft = useMemo(() => {
  const needs_lab = !!(
    formDraft.lab_cbc_platelet ||
    formDraft.lab_blood_typing ||
    formDraft.lab_uric_acid ||
    formDraft.lab_cholesterol ||
    formDraft.lab_glucose ||
    formDraft.lab_bun ||
    formDraft.lab_creatinine ||
    formDraft.lab_urinalysis ||
    formDraft.lab_fecalysis ||
    formDraft.lab_pregnancy_test ||
    formDraft.lab_hbsag ||
    (formDraft.lab_others_text && formDraft.lab_others_text.trim().length > 0)
  );

  const needs_xray = !!formDraft.xray_chest;
  return { ...formDraft, needs_lab, needs_xray };
}, [formDraft]);

useEffect(() => {
  setFormDraft((d) => {
    const needs_lab = !!(
      d.lab_cbc_platelet ||
      d.lab_blood_typing ||
      d.lab_uric_acid ||
      d.lab_cholesterol ||
      d.lab_glucose ||
      d.lab_bun ||
      d.lab_creatinine ||
      d.lab_urinalysis ||
      d.lab_fecalysis ||
      d.lab_pregnancy_test ||
      d.lab_hbsag ||
      (d.lab_others_text && d.lab_others_text.trim().length > 0)
    );

    const needs_xray = !!d.xray_chest;

    if (d.needs_lab === needs_lab && d.needs_xray === needs_xray) return d;
    return { ...d, needs_lab, needs_xray };
  });
}, [
  formDraft.lab_cbc_platelet,
  formDraft.lab_blood_typing,
  formDraft.lab_uric_acid,
  formDraft.lab_cholesterol,
  formDraft.lab_glucose,
  formDraft.lab_bun,
  formDraft.lab_creatinine,
  formDraft.lab_urinalysis,
  formDraft.lab_fecalysis,
  formDraft.lab_pregnancy_test,
  formDraft.lab_hbsag,
  formDraft.lab_others_text,
  formDraft.xray_chest,
]);

async function saveFormSlip() {
  if (!activeApprovedAppt) return;

  // lock after payment
  if (String(stepsRow?.payment_status || "").toLowerCase() === "completed") {
    setMsg("Form Slip is locked because payment is completed.");
    return;
  }

  setMsg("");
  setSavingForm(true);

  const payload = {
    needs_lab: computedDraft.needs_lab,
    needs_xray: computedDraft.needs_xray,

    lab_cbc_platelet: !!computedDraft.lab_cbc_platelet,
    lab_blood_typing: !!computedDraft.lab_blood_typing,
    lab_uric_acid: !!computedDraft.lab_uric_acid,
    lab_cholesterol: !!computedDraft.lab_cholesterol,
    lab_glucose: !!computedDraft.lab_glucose,
    lab_bun: !!computedDraft.lab_bun,
    lab_creatinine: !!computedDraft.lab_creatinine,
    lab_urinalysis: !!computedDraft.lab_urinalysis,
    lab_fecalysis: !!computedDraft.lab_fecalysis,
    lab_pregnancy_test: !!computedDraft.lab_pregnancy_test,
    lab_hbsag: !!computedDraft.lab_hbsag,
    lab_others_text: computedDraft.lab_others_text || "",
    xray_chest: !!computedDraft.xray_chest,

    updated_at: new Date().toISOString(),
  };

  // ✅ UPDATE only (PATCH)
  const { data, error } = await supabase
    .from("appointment_requirements")
    .update(payload)
    .eq("appointment_id", activeApprovedAppt.id)
    .select("*")
    .maybeSingle();

  if (error) {
    setMsg(`Failed to save Form Slip: ${error.message}`);
    setSavingForm(false);
    return;
  }

  // If update found no row, data will be null
  if (!data) {
    setMsg(
      "Form Slip row was not initialized yet. Please refresh. (Admin must create appointment_requirements when approving.)"
    );
    setSavingForm(false);
    return;
  }

  setReqRow(data);
  setMsg("Form Slip saved.");
  setSavingForm(false);
}

  /* ---------- Process steps ---------- */
  const normalizedReq = useMemo(() => normalizeRequirements(reqRow), [reqRow]);

  // ✅ UPDATED: registration -> payment -> triage -> labs/xray -> doctor -> release
  const processSteps = useMemo(() => {
    if (!activeApprovedAppt || !stepsRow) return [];

    const steps = stepsRow;
    const formReady = normalizedReq.formSubmitted;

    const paymentDoneFromPayments = String(latestPayment?.payment_status || "").toLowerCase() === "completed";
    const paymentDone = String(steps.payment_status || "").toLowerCase() === "completed" || paymentDoneFromPayments;

    const labActions = formReady
      ? [
          normalizedReq.req_cbc
            ? { label: "Complete Blood Count (CBC)", done: steps.lab_status === "completed" }
            : null,
          normalizedReq.req_urinalysis
            ? { label: "Urinalysis", done: steps.lab_status === "completed" }
            : null,
          normalizedReq.req_fecalysis
            ? { label: "Fecalysis", done: steps.lab_status === "completed" }
            : null,
        ].filter(Boolean)
      : [{ label: "Complete the Form Slip to see required lab exams", done: false }];

    const xrayActions = formReady
      ? [
          normalizedReq.req_chest_xray
            ? { label: "Chest X-ray", done: steps.xray_status === "completed" }
            : null,
        ].filter(Boolean)
      : [{ label: "Complete the Form Slip to see required X-ray exams", done: false }];

    const triageStatus = paymentDone ? steps.triage_status : "pending";

    const labStatus = !paymentDone
      ? "pending"
      : !formReady
      ? "pending"
      : normalizedReq.needs_lab
      ? steps.lab_status
      : "completed";

    const xrayStatus = !paymentDone
      ? "pending"
      : !formReady
      ? "pending"
      : normalizedReq.needs_xray
      ? steps.xray_status
      : "completed";

    return [
      {
        n: 1,
        title: "Registration & Check-in",
        status: steps.registration_status,
        subtitle: "Appointment approved and checked in to start the medical screening.",
      },
      {
        n: 2,
        title: "Payment",
        status: steps.payment_status,
        subtitle: "Payment must be completed before proceeding to vital signs and tests.",
      },
      {
        n: 3,
        title: "Vital Signs Assessment",
        status: triageStatus,
        subtitle: paymentDone
          ? "Nurse records height, weight, blood pressure, heart rate, and temperature."
          : "Waiting for payment confirmation before proceeding.",
      },
      {
        n: 4,
        title: "Laboratory Tests",
        status: labStatus,
        subtitle: !paymentDone
          ? "Waiting for payment confirmation."
          : !formReady
          ? "Please complete the Form Slip first. Required lab exams will appear here after submission."
          : normalizedReq.needs_lab
          ? "Proceed with required lab examinations based on your Form Slip."
          : "Not required for this appointment.",
        actions: !paymentDone
          ? [{ label: "Waiting for payment confirmation", done: false }]
          : labActions,
      },
      {
        n: 5,
        title: "X-ray",
        status: xrayStatus,
        subtitle: !paymentDone
          ? "Waiting for payment confirmation."
          : !formReady
          ? "Please complete the Form Slip first. Required X-ray exams will appear here after submission."
          : normalizedReq.needs_xray
          ? "Proceed with required X-ray examination based on your Form Slip."
          : "Not required.",
        actions: !paymentDone
          ? [{ label: "Waiting for payment confirmation", done: false }]
          : xrayActions,
      },
      {
        n: 6,
        title: "Doctor Review",
        status: steps.doctor_status,
        subtitle: "Doctor reviews all results and provides approval/clearance.",
      },
      {
        n: 7,
        title: "Release Medical Report",
        status: steps.release_status,
        subtitle: "Final report becomes available for viewing and PDF download.",
      },
    ];
  }, [activeApprovedAppt, stepsRow, normalizedReq]);

  function pageTitle() {
    switch (page) {
      case "dashboard":
        return "Dashboard";
      case "appointments":
        return "Appointments";
      case "process":
        return "Medical Process";
      case "labs":
        return "Lab Tests";
      case "payments":
        return "Payments";
      case "records":
        return "Medical Records";
      case "settings":
        return "Settings";
      default:
        return "Patient";
    }
  }

  function pageSubtitle() {
    switch (page) {
      case "dashboard":
        return "Overview and notifications";
      case "appointments":
        return "Request and track appointments";
      case "process":
        return "Step-by-step examination workflow + Form Slip";
      case "labs":
        return "View your lab results history";
      case "payments":
        return "View payment status and OR details";
      case "records":
        return "Printable medical records summary";
      case "settings":
        return "Profile, account, and security";
      default:
        return "";
    }
  }

  const formMeta = useMemo(() => normalizeRequirements(reqRow), [reqRow]);

  return (
    <div className="patient-dashboard-content">
      <header className="page-header no-print">
        <div className="page-header-main">
          <h1 className="page-title">{pageTitle()}</h1>
          {pageSubtitle() && <p className="page-subtitle">{pageSubtitle()}</p>}
        </div>
        <div className="page-actions" />
      </header>

      {notifSupported && topbarActionsEl
        ? createPortal(
            <NotificationBell
              notifications={notifications}
              loading={loadingNotifs}
              onMarkAllRead={markAllAsRead}
              autoMarkReadOnOpen
            />,
            topbarActionsEl
          )
        : null}

      {msg && <p className="page-msg">{msg}</p>}

        {/* DASHBOARD page: Health Progress (vitals) + Lab + Payment. No duplicate Latest Vitals. */}
        {page === "dashboard" && (
          <>
            <HealthProgressDashboard vitals={vitals} />
            <div className="page-card-grid" style={{ marginTop: 16 }}>
              <div className="card">
                <b>Lab</b>
                <div style={{ marginTop: 8, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.5 }}>
                  {latestLab ? (
                    <>
                      <div>CBC: {latestLab.cbc ?? "—"}</div>
                      <div>Urinalysis: {latestLab.urinalysis ?? "—"}</div>
                      <div>Fecalysis: {latestLab.fecalysis ?? "—"}</div>
                    </>
                  ) : (
                    "No lab results yet."
                  )}
                </div>
              </div>
              <div className="card">
                <b>Payment</b>
                <div style={{ marginTop: 8, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.5 }}>
                  {latestPayment ? (
                    <>
                      <div>Status: {latestPayment.payment_status}</div>
                      <div>OR #: {latestPayment.or_number ?? "—"}</div>
                      <div>Amount: {latestPayment.amount ?? "—"}</div>
                    </>
                  ) : (
                    "No payment record yet."
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* APPOINTMENTS page */}
        {page === "appointments" && (
          <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
            {!canBook && (
              <div className="card no-print" style={{ border: "1px solid rgba(234,179,8,0.25)" }}>
                <b style={{ display: "block", marginBottom: 6 }}>Booking Locked</b>
                <div style={{ opacity: 0.85, lineHeight: 1.5 }}>
                  {bookLockReason ||
                    "You can’t book a new appointment yet because your latest medical result is not released."}
                </div>
                {latestAppt && (
                  <div style={{ marginTop: 10, opacity: 0.8, fontSize: 13 }}>
                    Patient: <b>{patientName()}</b> • Latest appointment: <b>{latestAppt.appointment_type}</b> • Date:{" "}
                    <b>{formatPreferred(latestAppt.preferred_date)}</b> • Status: <b>{latestAppt.status}</b>
                    {latestSteps?.release_status ? (
                      <>
                        {" "}
                        • Release: <b>{latestSteps.release_status}</b>
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            )}

            <div className="appointment-grid">
              <div className="card">
                <div className="calendar-header">
                  <div>
                    <h4 style={{ margin: 0 }}>Appointment Calendar</h4>
                    <div className="calendar-subtitle">Yellow = fully booked day</div>
                  </div>
                  <div className="calendar-nav">
                    <button
                      className="calendar-nav-btn"
                      type="button"
                      onClick={() =>
                        setMonthCursor((d) => {
                          const next = new Date(d.getFullYear(), d.getMonth() - 1, 1);
                          return next < minDate ? minDate : next;
                        })
                      }
                      disabled={monthCursor.getFullYear() === MIN_YEAR && monthCursor.getMonth() === 0}
                    >
                      ‹
                    </button>
                    <div className="calendar-title">{monthLabel(monthCursor)}</div>
                    <button
                      className="calendar-nav-btn"
                      type="button"
                      onClick={() =>
                        setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                      }
                    >
                      ›
                    </button>
                  </div>
                </div>

                <div className="calendar-grid">
                  {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                    <div key={d} className="calendar-day-header">
                      {d}
                    </div>
                  ))}
                  {monthDays.map((d, idx) => {
                    if (!d) {
                      return <div key={`empty-${idx}`} className="calendar-day empty" />;
                    }
                    const key = dateKey(d);
                    const booked = bookedByDate.get(key) || 0;
                    const isFull = booked >= DAILY_CAPACITY;
                    const isToday = key === todayKey;
                    const isSelected = preferredDate === key;
                    const cls = [
                      "calendar-day",
                      isToday ? "today" : "",
                      isFull ? "full" : "",
                      booked > 0 && !isFull ? "busy" : "",
                      isSelected ? "selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <button
                        type="button"
                        key={key}
                        className={cls}
                        onClick={() => setPreferredDate(key)}
                        disabled={!canBook}
                        title={
                          isFull
                            ? "Fully booked"
                            : booked > 0
                              ? "Limited slots"
                              : "Available"
                        }
                      >
                        {d.getDate()}
                      </button>
                    );
                  })}
                </div>

                <div className="calendar-legend">
                  <span className="legend-item available">Available</span>
                  <span className="legend-item busy">Limited</span>
                  <span className="legend-item full">Fully booked</span>
                </div>
              </div>

              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <h4 style={{ margin: 0 }}>History Activity</h4>
                  <span className="text-muted text-sm">Latest updates</span>
                </div>
                <div className="activity-list">
                  {activityItems.length === 0 ? (
                    <div className="clinic-empty">No activity yet.</div>
                  ) : (
                    activityItems.map((a) => (
                      <div className="activity-item" key={a.id}>
                        <div className="activity-dot" />
                        <div className="activity-content">
                      <div className="activity-title">
                            {a.appointment_type || "Appointment"} • {a.status}
                          </div>
                          <div className="activity-subtitle">
                            Preferred date: {formatPreferred(a.preferred_date)}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="card no-print">
              <h4 style={{ marginTop: 0 }}>Request Appointment</h4>

              {/* ✅ ADD: show patient name here too */}
              <div style={{ marginBottom: 10, opacity: 0.85, fontSize: 13 }}>
                Booking as: <b>{patientName()}</b>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <select value={type} onChange={(e) => setType(e.target.value)} disabled={!canBook}>
                  <option value="pre-employment">Pre-employment</option>
                  <option value="ape">Annual Physical Exam (APE)</option>
                </select>

                <input
                  type="date"
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  disabled={!canBook}
                  min={String(MIN_YEAR) + "-01-01"}
                />

                <input
                  type="time"
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  disabled={!canBook}
                />

                <button onClick={requestAppointment} disabled={!canBook || !preferredDate || !preferredTime}>
                  Submit
                </button>
              </div>

              {!canBook && (
                <div style={{ marginTop: 10, opacity: 0.8, fontSize: 13 }}>
                  You can book again once your latest medical result is <b>Released</b>.
                </div>
              )}
            </div>

            <div className="card">
              <h4 style={{ marginTop: 0 }}>Appointment History</h4>
              <div style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead>
                    <tr>
                      {/* ✅ ADD: Patient Name FIRST */}
                      <th>Patient Name</th>
                      <th>Type</th>
                      <th>Preferred Date</th>
                      <th>Status</th>
                      <th>Rejection Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appointments.length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ opacity: 0.7 }}>
                          No appointments yet.
                        </td>
                      </tr>
                    ) : (
                      appointments.map((a) => (
                        <tr key={a.id}>
                          {/* ✅ Patient Name FIRST */}
                          <td>
                            <b>{patientName()}</b>
                          </td>

                          <td>{a.appointment_type}</td>
                          <td>{formatPreferred(a.preferred_date)}</td>
                          <td>
                            <b>{a.status}</b>
                          </td>
                          <td>{a.status === "rejected" ? a.rejection_reason || "—" : "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* MEDICAL PROCESS page */}
        {page === "process" && (
          <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
            {!activeApprovedAppt ? (
              <div className="card">
                <p style={{ opacity: 0.8, margin: 0 }}>
                  Medical process will appear once your appointment is <b>approved</b>.
                </p>
              </div>
            ) : !stepsRow ? (
              <div className="card">
                <p style={{ opacity: 0.8, margin: 0 }}>
                  Your appointment is approved, but process is still initializing. Please refresh.
                </p>
              </div>
            ) : (
              <>
                <FormSlipCard
                  appointment={activeApprovedAppt}
                  draft={computedDraft}
                  setDraft={setFormDraft}
                  saving={savingForm}
                  onSave={saveFormSlip}
                  submitted={formMeta.formSubmitted}
                />

                <div className="card">
                  <b>Medical Examination Process</b>
                  <div style={{ opacity: 0.8, marginTop: 6 }}>
                    Patient: <b>{patientName()}</b> • Appointment: <b>{activeApprovedAppt.appointment_type}</b> • Date:{" "}
                    <b>{formatPreferred(activeApprovedAppt.preferred_date)}</b>
                  </div>
                  <div style={{ marginTop: 8, opacity: 0.8, fontSize: 13 }}>
                    Form Slip: <b>{formMeta.formSubmitted ? "Submitted" : "Not yet submitted"}</b>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 12 }}>
                  {processSteps.map((s) => (
                    <StepCard
                      key={s.n}
                      number={s.n}
                      title={s.title}
                      status={s.status}
                      subtitle={s.subtitle}
                      actions={s.actions || []}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* LAB TESTS page */}
        {page === "labs" && (
          <div className="card" style={{ marginTop: 14 }}>
            <h4 style={{ marginTop: 0 }}>Lab Tests History</h4>
            <div style={{ overflowX: "auto" }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Appointment</th>
                    <th>CBC</th>
                    <th>Urinalysis</th>
                    <th>Fecalysis</th>
                    <th>Chest X-ray</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {labs.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ opacity: 0.7 }}>
                        No lab results yet.
                      </td>
                    </tr>
                  ) : (
                    labs.map((lab) => {
                      const appt = appointmentById.get(lab.appointment_id);
                      return (
                        <tr key={lab.id}>
                          <td>{lab.recorded_at ? new Date(lab.recorded_at).toLocaleDateString() : "—"}</td>
                          <td>{appt ? appt.appointment_type : lab.appointment_id ?? "—"}</td>
                          <td>{lab.cbc ?? "—"}</td>
                          <td>{lab.urinalysis ?? "—"}</td>
                          <td>{lab.fecalysis ?? "—"}</td>
                          <td>{lab.chest_xray ?? "—"}</td>
                          <td>{lab.remarks ?? "—"}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SETTINGS page */}
        {page === "settings" && (
          <div className="settings-shell">
            <div className="card no-print settings-tabs">
              <div className="settings-tab-list">
                {["profile", "account", "security"].map((k) => (
                  <button
                    key={k}
                    onClick={() => setSettingsTab(k)}
                    className={`settings-tab ${settingsTab === k ? "active" : ""}`}
                  >
                    {k === "profile" ? "Profile" : k === "account" ? "Account" : "Security"}
                  </button>
                ))}
              </div>

              {settingsMsg && <div className="settings-msg">{settingsMsg}</div>}
            </div>

            {settingsTab === "profile" && (
              <PatientProfile
                session={session}
                onProfileUpdated={(p) => {
                  setProfile((prev) => ({ ...(prev || {}), ...(p || {}) }));
                  setSettingsMsg("Profile updated!");
                }}
              />
            )}

            {settingsTab === "account" && (
              <div className="card settings-panel">
                <h4 style={{ marginTop: 0 }}>Account</h4>
                <div className="settings-label">Email</div>
                <input className="input" readOnly value={session?.user?.email || ""} />

                <div className="settings-label" style={{ marginTop: 14 }}>
                  Change Password
                </div>
                <input
                  className="input"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                />
                <button className="btn btn-primary" onClick={changePassword} disabled={savingSettings} style={{ marginTop: 10 }}>
                  {savingSettings ? "Updating..." : "Update Password"}
                </button>
              </div>
            )}

            {settingsTab === "security" && (
              <div className="card settings-panel">
                <h4 style={{ marginTop: 0 }}>Security</h4>
                <div className="settings-label" style={{ marginBottom: 10 }}>
                  Sign out of your account.
                </div>
                <button className="btn" onClick={logoutNow} disabled={savingSettings}>
                  {savingSettings ? "Signing out..." : "Logout"}
                </button>
              </div>
            )}
          </div>
        )}


        {/* PAYMENTS page */}
        {page === "payments" && (
          <div className="card" style={{ marginTop: 14 }}>
            <h4 style={{ marginTop: 0 }}>Payments History</h4>
            <div style={{ overflowX: "auto" }}>
              <table className="table">
                <thead>
                  <tr>
                    {/* ✅ ADD: Patient Name FIRST */}
                    <th>Patient Name</th>
                    <th>Date</th>
                    <th>Appointment</th>
                    <th>Status</th>
                    <th>OR #</th>
                    <th>Amount</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ opacity: 0.7 }}>
                        No payment records yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => {
                      const appt = appointmentById.get(p.appointment_id);
                      return (
                        <tr key={p.id}>
                          {/* ✅ Patient Name FIRST */}
                          <td>
                            <b>{patientName()}</b>
                          </td>

                          <td>{new Date(p.recorded_at).toLocaleString()}</td>
                          <td>{appt ? appt.appointment_type : p.appointment_id}</td>
                          <td>
                            <b>{p.payment_status}</b>
                          </td>
                          <td>{p.or_number ?? "—"}</td>
                          <td>{p.amount ?? "—"}</td>
                          <td>{p.notes ?? "—"}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

                {/* MEDICAL RECORDS page */}
        {page === "records" && (
          <div className="card" style={{ marginTop: 14 }}>
            <h4 style={{ marginTop: 0 }}>Medical Records</h4>

            {!stepsRow ? (
              <p style={{ opacity: 0.7 }}>No approved appointment yet.</p>
            ) : (
              <>
                <div style={{ marginBottom: 10, opacity: 0.85, lineHeight: 1.6 }}>
                  Patient: <b>{patientName()}</b>
                  <br />
                  Appointment: <b>{activeApprovedAppt?.appointment_type ?? "—"}</b>
                  <br />
                  Preferred Date: <b>{formatPreferred(activeApprovedAppt?.preferred_date ?? "—")}</b>
                  <br />
                  Release Status: <b>{stepsRow?.release_status ?? "—"}</b>
                </div>

                <button onClick={downloadReport} disabled={!canDownloadReport(stepsRow)}>
                  Download Medical Examination Report (PDF)
                </button>

                {!canDownloadReport(stepsRow) && (
                  <div style={{ marginTop: 8, fontSize: 13, opacity: 0.7 }}>
                    The medical report will be available once the doctor has reviewed and released it.
                  </div>
                )}
              </>
            )}
          </div>
        )}
    </div>
  );
}
