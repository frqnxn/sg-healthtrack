// src/dashboards/DoctorDashboard.jsx
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { generateMedicalReportPdf } from "../utils/generateMedicalReportPdf";

const XRAY_BUCKET = "xray-results";

const TABS = [
  { key: "patient", label: "Patient Info" },
  { key: "history", label: "Medical & Social History" },
  { key: "physical", label: "Physical Exam" },
  { key: "vitals", label: "Vitals / Vision / OB / Dental" },
  { key: "lab", label: "Lab & Diagnostic" },
  { key: "radiology", label: "Radiology" },
  { key: "final", label: "Consent + Final" },
];

// ---------- helpers ----------
function calcAge(isoDate) {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return String(age);
}

function safe(v) {
  return v === null || v === undefined ? "" : String(v);
}

function isPdf(path) {
  return safe(path).toLowerCase().endsWith(".pdf");
}

// ---------- Error Boundary (prevents blank page) ----------
class DashboardErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, err: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, err: error };
  }
  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error("DoctorDashboard crashed:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: "100vh", padding: 18, background: "linear-gradient(180deg,#f0fdfa,#f8fafc,#fff)" }}>
          <div style={{ maxWidth: 900, margin: "0 auto" }}>
            <div
              style={{
                background: "white",
                borderRadius: 18,
                border: "1px solid rgba(15,23,42,0.10)",
                boxShadow: "0 12px 40px rgba(2,6,23,0.08)",
                padding: 16,
                color: "#0f172a",
              }}
            >
              <div style={{ fontWeight: 900, fontSize: 16 }}>Doctor Dashboard Error</div>
              <div style={{ marginTop: 8, fontSize: 13, opacity: 0.85 }}>
                {String(this.state.err?.message || this.state.err || "Unknown error")}
              </div>
              <div style={{ marginTop: 10, fontSize: 12, opacity: 0.75 }}>
                Open DevTools → Console, copy the red error, then send it to me.
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------- UI ----------
function Card({ children, style }) {
  return (
    <div
      style={{
        background: "white",
        borderRadius: 18,
        border: "1px solid rgba(15,23,42,0.10)",
        boxShadow: "0 12px 40px rgba(2,6,23,0.06)",
        padding: 14,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Pill({ children }) {
  return (
    <span
      style={{
        fontSize: 12,
        padding: "5px 10px",
        borderRadius: 999,
        background: "rgba(20,184,166,0.12)",
        border: "1px solid rgba(20,184,166,0.40)",
        color: "#0f172a",
        fontWeight: 900,
      }}
    >
      {children}
    </span>
  );
}

function Label({ children }) {
  return <div style={{ fontSize: 12, color: "rgba(15,23,42,0.70)", marginBottom: 6 }}>{children}</div>;
}

function Input({ value, onChange, placeholder, disabled, type = "text" }) {
  return (
    <input
      type={type}
      value={value ?? ""}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      style={{
        width: "100%",
        padding: "11px 12px",
        borderRadius: 12,
        border: "1px solid rgba(15,23,42,0.12)",
        outline: "none",
        background: disabled ? "rgba(2,6,23,0.03)" : "white",
        color: "#0f172a",
      }}
    />
  );
}

function Textarea({ value, onChange, placeholder, rows = 5, disabled }) {
  return (
    <textarea
      value={value ?? ""}
      onChange={onChange}
      placeholder={placeholder}
      rows={rows}
      disabled={disabled}
      style={{
        width: "100%",
        padding: "11px 12px",
        borderRadius: 12,
        border: "1px solid rgba(15,23,42,0.12)",
        outline: "none",
        background: disabled ? "rgba(2,6,23,0.03)" : "white",
        color: "#0f172a",
        resize: "vertical",
      }}
    />
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      type="button"
      style={{
        padding: "10px 12px",
        borderRadius: 999,
        border: active ? "1px solid rgba(20,184,166,0.70)" : "1px solid rgba(15,23,42,0.12)",
        background: active ? "rgba(20,184,166,0.14)" : "white",
        color: "#0f172a",
        fontWeight: 800,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

function PrimaryButton({ children, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      type="button"
      className="clinic-btn clinic-btn-primary"
      style={{ padding: "10px 14px", fontWeight: 800 }}
    >
      {children}
    </button>
  );
}

function SecondaryButton({ children, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      type="button"
      className="clinic-btn clinic-btn-secondary"
      style={{ padding: "10px 14px", fontWeight: 800 }}
    >
      {children}
    </button>
  );
}

function ReportLoadingSkeleton() {
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="clinic-skeleton" style={{ width: 100, height: 36 }} />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="clinic-skeleton" style={{ height: 44 }} />
        ))}
      </div>
      <div className="clinic-skeleton" style={{ height: 120 }} />
      <div style={{ fontSize: 13, color: "var(--text-muted, rgba(15,23,42,0.7))" }}>
        Loading patient report…
      </div>
    </div>
  );
}

// ---------- Component ----------
export default function DoctorDashboard({ session }) {
  const userId = session?.user?.id;

  const [msg, setMsg] = useState("");
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [loadingCase, setLoadingCase] = useState(false);

  const [queue, setQueue] = useState([]);
  const [patientNameMap, setPatientNameMap] = useState({});

  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("patient");

  const [selected, setSelected] = useState(null);

  // merged data
  const [patient, setPatient] = useState(null);
  const [appointment, setAppointment] = useState(null);
  const [steps, setSteps] = useState(null);
  const [lab, setLab] = useState(null);
  const [xray, setXray] = useState(null);
  const [xrayUrl, setXrayUrl] = useState("");

  // doctor inputs
  const [evaluation, setEvaluation] = useState("");
  const [doctorRemarks, setDoctorRemarks] = useState("");
  const [recommendation, setRecommendation] = useState("");
  const [saving, setSaving] = useState(false);

  function patientName(id) {
    return patientNameMap[id]?.trim() || "(No name)";
  }

  async function loadPatientNames(ids) {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    if (!uniq.length) return;

    const { data, error } = await supabase.from("profiles").select("id, full_name").in("id", uniq);
    if (error || !data) return;

    setPatientNameMap((prev) => {
      const next = { ...prev };
      data.forEach((p) => (next[p.id] = p.full_name || ""));
      return next;
    });
  }

  /**
   * ✅ FIXED queue query (no updated_at ordering)
   */
  async function loadQueue() {
    setLoadingQueue(true);
    setMsg("");

    const { data, error } = await supabase
      .from("appointment_steps")
      .select(
        `
        appointment_id,
        lab_status,
        xray_status,
        doctor_status,
        appointments:appointment_id (
          id,
          patient_id,
          appointment_type,
          preferred_date,
          created_at
        )
      `
      )
      .eq("lab_status", "completed")
      .eq("xray_status", "completed")
      .or("doctor_status.is.null,doctor_status.neq.completed")
      .order("appointment_id", { ascending: true });

    if (error) {
      setQueue([]);
      setMsg("Failed to load doctor queue: " + error.message);
      setLoadingQueue(false);
      return;
    }

    const rows =
      (data || [])
        .map((r) => {
          const a = r.appointments;
          if (!a?.id) return null;
          return {
            appointment_id: r.appointment_id,
            patient_id: a.patient_id,
            appointment_type: a.appointment_type,
            preferred_date: a.preferred_date,
            created_at: a.created_at,
          };
        })
        .filter(Boolean) || [];

    setQueue(rows);
    await loadPatientNames(rows.map((x) => x.patient_id));
    setLoadingQueue(false);
  }

  useEffect(() => {
    loadQueue();

    const ch = supabase
      .channel("doctor-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "appointment_steps" }, loadQueue)
      .on("postgres_changes", { event: "*", schema: "public", table: "lab_results" }, loadQueue)
      .on("postgres_changes", { event: "*", schema: "public", table: "xray_results" }, loadQueue)
      .subscribe();

    return () => supabase.removeChannel(ch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredQueue = useMemo(() => {
    const q = (search || "").trim().toLowerCase();
    if (!q) return queue;

    return queue.filter((r) => {
      const name = patientName(r.patient_id).toLowerCase();
      const type = String(r.appointment_type || "").toLowerCase();
      const date = String(r.preferred_date || "").toLowerCase();
      return name.includes(q) || type.includes(q) || date.includes(q);
    });
  }, [queue, search, patientNameMap]);

  async function openCase(row) {
    setLoadingCase(true);
    setSelected(row);
    setMsg("");
    setActiveTab("patient");

    setPatient(null);
    setAppointment(null);
    setSteps(null);
    setLab(null);
    setXray(null);
    setXrayUrl("");
    setEvaluation("");
    setDoctorRemarks("");
    setRecommendation("");

    try {
      // 1) appointment
      const { data: appt, error: apptErr } = await supabase
        .from("appointments")
        .select("*")
        .eq("id", row.appointment_id)
        .maybeSingle();

      if (apptErr) throw new Error("Failed to load appointment: " + apptErr.message);
      setAppointment(appt || null);

      // 2) steps
      const { data: st, error: stErr } = await supabase
        .from("appointment_steps")
        .select("*")
        .eq("appointment_id", row.appointment_id)
        .maybeSingle();

      if (stErr) throw new Error("Failed to load appointment_steps: " + stErr.message);
      setSteps(st || null);

      // 3) patient profile
      const patientId = appt?.patient_id || row.patient_id;
      if (patientId) {
        const { data: prof, error: profErr } = await supabase.from("profiles").select("*").eq("id", patientId).maybeSingle();
        if (profErr) throw new Error("Failed to load patient profile: " + profErr.message);
        setPatient(prof || null);
      }

      // 4) lab_results
      const { data: labRow, error: labErr } = await supabase
        .from("lab_results")
        .select("*")
        .eq("appointment_id", row.appointment_id)
        .maybeSingle();

      if (labErr) throw new Error("Failed to load lab_results: " + labErr.message);
      setLab(labRow || null);

      if (labRow?.doctor_notes) setEvaluation(String(labRow.doctor_notes || ""));

      // 5) xray_results
      const { data: xrayRow, error: xrayErr } = await supabase
        .from("xray_results")
        .select("*")
        .eq("appointment_id", row.appointment_id)
        .maybeSingle();

      if (xrayErr) throw new Error("Failed to load xray_results: " + xrayErr.message);
      setXray(xrayRow || null);

      // signed URL for xray file
      if (xrayRow?.file_path) {
        const { data: signed, error: signErr } = await supabase.storage
          .from(XRAY_BUCKET)
          .createSignedUrl(xrayRow.file_path, 60 * 10);

        if (signErr) {
          setMsg("X-ray link error: " + signErr.message);
        } else {
          setXrayUrl(signed?.signedUrl || "");
        }
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error("openCase error:", e);
      setMsg(e?.message || "Failed to open case.");
    } finally {
      setLoadingCase(false);
    }
  }

  async function downloadPdf() {
    try {
      setMsg("");
      if (!selected?.appointment_id) throw new Error("No case selected.");
      if (!patient) throw new Error("Patient data not loaded.");
      if (!appointment) throw new Error("Appointment data not loaded.");

      const pdfData = {
        patient,
        appointment,
        steps,
        lab,
        xray,
        doctor: {
          evaluation: evaluation?.trim() || "",
          remarks: doctorRemarks?.trim() || "",
          recommendation: recommendation?.trim() || "",
          doctorEmail: session?.user?.email || "",
        },
      };

      await generateMedicalReportPdf(pdfData);
      setMsg("PDF generated.");
    } catch (e) {
      setMsg("PDF error: " + (e?.message || e));
    }
  }

  async function finalizeAndComplete() {
    try {
      setMsg("");
      if (!userId) throw new Error("No session user. Please relogin.");
      if (!selected?.appointment_id) throw new Error("No case selected.");
      if (!evaluation.trim()) throw new Error("Evaluation is required.");

      setSaving(true);

      const doctorNotesCombined = [
        `EVALUATION: ${evaluation.trim()}`,
        doctorRemarks.trim() ? `REMARKS: ${doctorRemarks.trim()}` : "",
        recommendation.trim() ? `RECOMMENDATION: ${recommendation.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const { error: labUpdErr } = await supabase
        .from("lab_results")
        .update({
          doctor_notes: doctorNotesCombined,
          approval_status: "approved",
          approved_by: userId,
          approved_at: new Date().toISOString(),
        })
        .eq("appointment_id", selected.appointment_id);

      if (labUpdErr) throw labUpdErr;

      const { error: stErr } = await supabase
        .from("appointment_steps")
        .update({ doctor_status: "completed" })
        .eq("appointment_id", selected.appointment_id);

      if (stErr) throw stErr;

      setSelected(null);
      setPatient(null);
      setAppointment(null);
      setSteps(null);
      setLab(null);
      setXray(null);
      setXrayUrl("");
      setEvaluation("");
      setDoctorRemarks("");
      setRecommendation("");

      setMsg("Finalized ✅ Marked completed ✅");
      await loadQueue();
    } catch (e) {
      setMsg("Finalize failed: " + (e?.message || e));
    } finally {
      setSaving(false);
    }
  }

  const patientHeader = useMemo(() => {
    const fullName = patient?.full_name || patientName(selected?.patient_id);
    const gender = patient?.gender || "";
    const birth = patient?.birth_date || patient?.birthdate || "";
    const age = calcAge(birth);
    return { fullName, gender, birth, age };
  }, [patient, selected, patientNameMap]);

  const companyName = appointment?.company_name || appointment?.company || "";
  const saNo = appointment?.sa_no || "";

  const content = useMemo(() => {
    if (!selected) return null;
    const safeDate = appointment?.preferred_date || selected?.preferred_date || "";
    const reportDate = safeDate || new Date().toISOString().slice(0, 10);
    return {
      reportDate,
      address: patient?.address || "",
      contact: patient?.contact_no || patient?.phone || "",
      heightFt: patient?.height_ft || "",
      heightIn: patient?.height_in || "",
      weight: patient?.weight_lbs || patient?.weight || "",
      status: appointment?.status || "",
    };
  }, [selected, appointment, patient]);

  const isXrayPdf = useMemo(() => isPdf(xray?.file_path), [xray]);

  return (
    <DashboardErrorBoundary>
      <div style={{ minHeight: "100vh", padding: 18 }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }}>
          {/* Top clinic header bar */}
          <div
            className="card"
            style={{
              marginBottom: 14,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "grid", gap: 4 }}>
              <div style={{ fontSize: 18, fontWeight: 900, color: "#0f172a" }}>Doctor Dashboard</div>
              <div style={{ fontSize: 12, color: "rgba(15,23,42,0.70)" }}>
                Ready = lab completed + xray completed, doctor not completed
              </div>
              <div style={{ fontSize: 12, color: "rgba(15,23,42,0.65)" }}>
                Logged in as: <b>{session?.user?.email}</b>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ width: 320, maxWidth: "100%" }}>
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient / type / date..." />
              </div>
            </div>
          </div>

          {msg ? <Card style={{ marginBottom: 12, borderColor: "rgba(20,184,166,0.25)" }}>{msg}</Card> : null}

          <div className="doctor-dashboard-grid">
            {/* Queue (taller, scrollable) */}
            <Card style={{ minHeight: "72vh", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                <div style={{ fontWeight: 900, color: "#0f172a" }}>Doctor Queue</div>
                <div style={{ fontSize: 12, color: "rgba(15,23,42,0.70)" }}>{filteredQueue.length} case(s)</div>
              </div>

              <div style={{ marginTop: 12, overflow: "auto", flex: 1, minHeight: 0 }}>
                <table className="clinic-table">
                  <thead>
                    <tr>
                      <th>Patient</th>
                      <th>Type</th>
                      <th>Date</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredQueue.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: 12, color: "rgba(15,23,42,0.70)" }}>
                          No ready cases.
                        </td>
                      </tr>
                    ) : (
                      filteredQueue.map((r) => {
                        const isSelected = selected?.appointment_id === r.appointment_id;
                        return (
                          <tr
                            key={r.appointment_id}
                            style={{
                              background: isSelected ? "rgba(20,184,166,0.06)" : "transparent",
                            }}
                          >
                            <td style={{ fontWeight: 800 }}>{patientName(r.patient_id)}</td>
                            <td>{r.appointment_type || "—"}</td>
                            <td>{r.preferred_date || "—"}</td>
                            <td>
                              <PrimaryButton onClick={() => openCase(r)} disabled={loadingCase}>
                                {loadingCase && isSelected ? "Opening..." : "Open"}
                              </PrimaryButton>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Report */}
            <Card style={{ minHeight: "72vh", display: "flex", flexDirection: "column" }}>
              {!selected ? (
                <div className="clinic-empty">
                  <strong>No case selected</strong>
                  Select a case from the queue to encode the final report.
                </div>
              ) : loadingCase ? (
                <ReportLoadingSkeleton />
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ fontWeight: 900, fontSize: 16, color: "#0f172a" }}>
                      Physical / Medical Examination Report
                    </div>

                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <SecondaryButton onClick={downloadPdf}>Download PDF</SecondaryButton>
                      <PrimaryButton onClick={finalizeAndComplete} disabled={saving}>
                        {saving ? "Saving..." : "Finalize & Mark Completed"}
                      </PrimaryButton>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
                    {TABS.map((t) => (
                      <TabButton key={t.key} active={activeTab === t.key} onClick={() => setActiveTab(t.key)}>
                        {t.label}
                      </TabButton>
                    ))}
                  </div>

                  <div className="doctor-report-scroll">
                    {activeTab === "patient" && (
                      <div style={{ display: "grid", gap: 12 }}>
                        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                          <Pill>Auto-filled</Pill>
                          <div style={{ fontSize: 12, color: "rgba(15,23,42,0.70)" }}>Header fields (match PDF)</div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                          <div>
                            <Label>Date</Label>
                            <Input value={content?.reportDate || ""} disabled />
                          </div>
                          <div>
                            <Label>Company</Label>
                            <Input value={companyName || ""} disabled />
                          </div>

                          <div>
                            <Label>Patient’s name</Label>
                            <Input value={patientHeader.fullName || ""} disabled />
                          </div>
                          <div>
                            <Label>SA No</Label>
                            <Input value={saNo || ""} disabled />
                          </div>

                          <div>
                            <Label>Gender</Label>
                            <Input value={patientHeader.gender || ""} disabled />
                          </div>
                          <div>
                            <Label>Birth Date</Label>
                            <Input value={patientHeader.birth || ""} disabled />
                          </div>

                          <div>
                            <Label>Status</Label>
                            <Input value={content?.status || ""} disabled />
                          </div>
                          <div>
                            <Label>Age</Label>
                            <Input value={patientHeader.age || ""} disabled />
                          </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                          <div>
                            <Label>Height (ft)</Label>
                            <Input value={content?.heightFt || ""} disabled />
                          </div>
                          <div>
                            <Label>Height (inch)</Label>
                            <Input value={content?.heightIn || ""} disabled />
                          </div>
                          <div>
                            <Label>Weight (lbs.)</Label>
                            <Input value={content?.weight || ""} disabled />
                          </div>
                          <div>
                            <Label>Contact No.</Label>
                            <Input value={content?.contact || ""} disabled />
                          </div>
                        </div>

                        <div>
                          <Label>Address</Label>
                          <Input value={content?.address || ""} disabled />
                        </div>
                      </div>
                    )}

                    {activeTab === "lab" && (
                      <div style={{ display: "grid", gap: 12 }}>
                        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                          <Pill>Auto-filled from lab_results</Pill>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                          <div>
                            <Label>Hematology (CBC)</Label>
                            <Input value={lab?.cbc || ""} disabled />
                          </div>
                          <div>
                            <Label>Platelet</Label>
                            <Input value={lab?.cbc_platelet || ""} disabled />
                          </div>

                          <div>
                            <Label>Urinalysis</Label>
                            <Input value={lab?.urinalysis || ""} disabled />
                          </div>
                          <div>
                            <Label>Fecalysis</Label>
                            <Input value={lab?.fecalysis || ""} disabled />
                          </div>

                          <div>
                            <Label>ECG</Label>
                            <Input value={lab?.ecg || ""} disabled />
                          </div>
                          <div>
                            <Label>HBsAg</Label>
                            <Input value={lab?.hbsag || ""} disabled />
                          </div>

                          <div>
                            <Label>Pregnancy Test</Label>
                            <Input value={lab?.pregnancy_test || ""} disabled />
                          </div>
                          <div>
                            <Label>Blood Type</Label>
                            <Input value={lab?.blood_type || lab?.blood_typing || ""} disabled />
                          </div>

                          <div>
                            <Label>Drug Test</Label>
                            <Input value={lab?.drug_test || ""} disabled />
                          </div>
                          <div>
                            <Label>Others</Label>
                            <Input value={lab?.others || lab?.lab_others_result || ""} disabled />
                          </div>
                        </div>

                        <div>
                          <Label>Lab Remarks</Label>
                          <Textarea value={lab?.remarks || ""} rows={4} disabled />
                        </div>
                      </div>
                    )}

                    {activeTab === "radiology" && (
                      <div style={{ display: "grid", gap: 12 }}>
                        {!xray?.file_path ? (
                          <div style={{ color: "rgba(15,23,42,0.70)" }}>No X-ray file found.</div>
                        ) : (
                          <>
                            <div>
                              <Label>Uploaded X-ray</Label>
                              {xrayUrl ? (
                                <a
                                  href={x_tf(xrayUrl)}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ color: "#0f766e", fontWeight: 900 }}
                                >
                                  Open X-ray File
                                </a>
                              ) : (
                                <div style={{ fontSize: 12, color: "rgba(15,23,42,0.65)" }}>Loading file link…</div>
                              )}
                              <div style={{ fontSize: 12, color: "rgba(15,23,42,0.65)", marginTop: 6 }}>
                                {safe(xray?.file_path)}
                              </div>
                            </div>

                            {/* Preview (safe) */}
                            {xrayUrl ? (
                              isXrayPdf ? (
                                <iframe
                                  title="X-ray PDF"
                                  src={x_tf(xrayUrl)}
                                  style={{
                                    width: "100%",
                                    height: 520,
                                    border: "1px solid rgba(15,23,42,0.12)",
                                    borderRadius: 14,
                                    background: "white",
                                  }}
                                />
                              ) : (
                                <img
                                  src={x_tf(xrayUrl)}
                                  alt="X-ray"
                                  style={{
                                    width: "100%",
                                    border: "1px solid rgba(15,23,42,0.12)",
                                    borderRadius: 14,
                                    background: "white",
                                  }}
                                />
                              )
                            ) : null}

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                              <div>
                                <Label>Radiologist Findings</Label>
                                <Textarea value={xray?.findings || ""} rows={6} disabled />
                              </div>
                              <div>
                                <Label>Radiologist Remarks</Label>
                                <Textarea value={xray?.remarks || ""} rows={6} disabled />
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {activeTab === "final" && (
                      <div style={{ display: "grid", gap: 12 }}>
                        <div>
                          <Label>Evaluation (Required)</Label>
                          <Textarea
                            value={evaluation}
                            onChange={(e) => setEvaluation(e.target.value)}
                            placeholder="Evaluations: (required)"
                            rows={5}
                            disabled={saving}
                          />
                        </div>

                        <div>
                          <Label>Remarks</Label>
                          <Textarea
                            value={doctorRemarks}
                            onChange={(e) => setDoctorRemarks(e.target.value)}
                            placeholder="Remarks (optional)"
                            rows={4}
                            disabled={saving}
                          />
                        </div>

                        <div>
                          <Label>Recommendations</Label>
                          <Textarea
                            value={recommendation}
                            onChange={(e) => setRecommendation(e.target.value)}
                            placeholder="Recommendations (optional)"
                            rows={4}
                            disabled={saving}
                          />
                        </div>

                        <Card style={{ padding: 12, borderColor: "rgba(20,184,166,0.25)", background: "rgba(20,184,166,0.08)" }}>
                          <div style={{ fontWeight: 900, color: "#0f172a" }}>Consent</div>
                          <div style={{ marginTop: 6, fontSize: 12, color: "rgba(15,23,42,0.70)", lineHeight: 1.5 }}>
                            “I hereby permit SmartGuys Community Health Care and the examining physician to furnish my employer such
                            information pertaining to my health status and other pertinent medical findings…”
                          </div>
                        </Card>
                      </div>
                    )}

                    {(activeTab === "history" || activeTab === "physical" || activeTab === "vitals") && (
                      <div style={{ color: "rgba(15,23,42,0.70)" }}>
                        This tab is ready. Next step is wiring it to your database tables.
                        <div style={{ marginTop: 8, fontSize: 12, color: "rgba(15,23,42,0.60)" }}>
                          Send me the table name + column list for this section and I’ll connect it like lab_results.
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </Card>
          </div>
        </div>
      </div>
    </DashboardErrorBoundary>
  );
}

/**
 * (Optional) If you ever need to sanitize URLs,
 * keep this as a passthrough for now.
 */
function x_tf(url) {
  return url;
}
