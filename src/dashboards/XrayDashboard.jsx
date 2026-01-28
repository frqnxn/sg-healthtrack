// src/dashboards/XrayDashboard.jsx  (RADTECH)
// ✅ Working version: fixes selected.id missing, fixes appointment_id null error,
// ✅ uses consistent bucket, handles upload state, and "dissolves" after upload.

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const BUCKET = "xray-results"; // ✅ make sure this bucket exists in Supabase Storage

function Badge({ status }) {
  const s = String(status || "pending").toLowerCase();
  const label = s === "completed" ? "Completed" : s === "uploaded" ? "Uploaded" : "Pending";

  const bg =
    s === "completed"
      ? "rgba(34,197,94,0.16)"
      : s === "uploaded"
      ? "rgba(59,130,246,0.16)"
      : "rgba(148,163,184,0.12)";

  const br =
    s === "completed"
      ? "rgba(34,197,94,0.35)"
      : s === "uploaded"
      ? "rgba(59,130,246,0.35)"
      : "rgba(148,163,184,0.25)";

  const color =
    s === "completed"
      ? "rgba(34,197,94,0.95)"
      : s === "uploaded"
      ? "rgba(59,130,246,0.95)"
      : "rgba(148,163,184,0.95)";

  return (
    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        border: `1px solid ${br}`,
        background: bg,
        color,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}

export default function XrayDashboard({ session }) {
  const userId = session?.user?.id;

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const [queue, setQueue] = useState([]);
  const [selected, setSelected] = useState(null);
  const [patientNameMap, setPatientNameMap] = useState({});

  const [search, setSearch] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  function patientName(id) {
    return patientNameMap[id]?.trim() || "(No name)";
  }

  async function loadPatientNames(ids) {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    if (!uniq.length) return;

    const { data, error } = await supabase.from("profiles").select("id, full_name").in("id", uniq);
    if (error) return;

    setPatientNameMap((prev) => {
      const next = { ...prev };
      (data || []).forEach((p) => (next[p.id] = p.full_name || ""));
      return next;
    });
  }

  // ✅ RadTech queue: show only cases that are NOT uploaded/completed
  async function loadQueue() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("appointment_steps")
      .select(
        `
        appointment_id,
        xray_status,
        appointments:appointment_id (
          id,
          patient_id,
          appointment_type,
          preferred_date,
          created_at
        )
      `
      )
      .neq("xray_status", "uploaded")
      .neq("xray_status", "completed")
      .order("updated_at", { ascending: true });

    if (error) {
      setQueue([]);
      setMsg("Failed to load queue: " + error.message);
      setLoading(false);
      return;
    }

    const rows = (data || [])
      .map((r) => {
        const a = r.appointments;
        if (!a?.id) return null;

        // ✅ IMPORTANT: ensure we have BOTH id and appointment_id,
        // and set id = appointment_id for easy usage in UI/upload.
        return {
          id: a.id, // appointment id
          appointment_id: r.appointment_id || a.id, // same value, kept for clarity
          patient_id: a.patient_id,
          appointment_type: a.appointment_type,
          preferred_date: a.preferred_date,
          created_at: a.created_at,
          xray_status: r.xray_status || "pending",
        };
      })
      .filter(Boolean);

    setQueue(rows);
    await loadPatientNames(rows.map((x) => x.patient_id));
    setLoading(false);
  }

  useEffect(() => {
    loadQueue();

    // ✅ realtime refresh
    const ch = supabase
      .channel("xray-radtech-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "appointment_steps" }, () => loadQueue())
      .on("postgres_changes", { event: "*", schema: "public", table: "xray_results" }, () => loadQueue())
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return queue;

    return queue.filter((r) => {
      const name = patientName(r.patient_id).toLowerCase();
      const type = String(r.appointment_type || "").toLowerCase();
      return name.includes(q) || type.includes(q);
    });
  }, [queue, search, patientNameMap]);

  function openCase(row) {
    // ✅ row.id is now guaranteed (appointment id)
    setSelected(row);
    setMsg("");
    setFile(null);
  }

  async function uploadAndMarkDone() {
    try {
      setMsg("");
      setUploading(true);

      // ✅ Use a safe appointment id
      const apptId = selected?.id ?? selected?.appointment_id;
      if (!apptId) throw new Error("No valid case selected (missing appointment id).");
      if (!selected?.patient_id) throw new Error("Selected case missing patient_id.");
      if (!file) throw new Error("Please choose a file.");

      // allow only images/PDF
      const ok = file.type?.startsWith("image/") || file.type === "application/pdf";
      if (!ok) throw new Error("Only image files or PDF are allowed.");

      const safeName = file.name.replace(/[^\w.\-]+/g, "_");
      const filePath = `${apptId}/${Date.now()}-${safeName}`;

      // ✅ Upload to bucket
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(filePath, file, {
        upsert: true,
        contentType: file.type || undefined,
      });
      if (upErr) {
        // common: "Bucket not found" → BUCKET name wrong or bucket not created
        throw upErr;
      }

      // ✅ Save / update xray_results
      const appointmentId = selected?.id ?? selected?.appointment_id;
      const examDate =
        selected?.preferred_date ||
        new Date().toISOString().slice(0, 10);

      const { error: dbErr } = await supabase
        .from("xray_results")
        .upsert(
          {
            appointment_id: apptId,
            patient_id: selected.patient_id,

            // ✅ REQUIRED by NOT NULL constraint
            exam_date: examDate,

            file_path: filePath,
            status: "uploaded",

            uploaded_by: userId || null,          // keep only if column exists
            uploaded_at: new Date().toISOString() // keep only if column exists
          },
          { onConflict: "appointment_id" }
        );

      if (dbErr) throw dbErr;


      // ✅ Update step status so it disappears from radtech queue
      const { error: stepErr } = await supabase
        .from("appointment_steps")
        .update({ xray_status: "uploaded" })
        .eq("appointment_id", apptId);

      if (stepErr) throw stepErr;

      setMsg("Uploaded and marked done.");
      await loadQueue();

      // dissolve UI
      setSelected(null);
      setFile(null);
    } catch (e) {
      setMsg(`Upload failed: ${e?.message || e}`);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ marginBottom: 6 }}>X-ray Dashboard (RadTech)</h3>
          <div style={{ opacity: 0.8, fontSize: 13 }}>Upload X-ray only → sends to Radiologist</div>
          <div style={{ opacity: 0.7, fontSize: 12, marginTop: 6 }}>
            Logged in as: <b>{session?.user?.email}</b>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patient / type..."
            style={styles.input}
          />
        </div>
      </div>

      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 12 }}>
        {/* Queue */}
        <div className="card">
          <b>Cases</b>
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Type</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredQueue.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ opacity: 0.7 }}>
                      No pending X-ray cases.
                    </td>
                  </tr>
                ) : (
                  filteredQueue.map((r) => (
                    <tr key={r.appointment_id || r.id}>
                      <td>
                        <b>{patientName(r.patient_id)}</b>
                      </td>
                      <td>{r.appointment_type}</td>
                      <td>{r.preferred_date}</td>
                      <td>
                        <Badge status={r.xray_status} />
                      </td>
                      <td>
                        <button onClick={() => openCase(r)}>Open</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Upload panel */}
        <div className="card" style={{ padding: 12 }}>
          <b>X-ray Upload</b>

          {!selected ? (
            <div style={{ marginTop: 12, opacity: 0.8 }}>Select a case to upload.</div>
          ) : (
            <>
              <div style={{ marginTop: 10, opacity: 0.85, lineHeight: 1.6 }}>
                Patient: <b>{patientName(selected.patient_id)}</b>
                <br />
                Appointment: <b>{selected.appointment_type}</b>
                <br />
                Preferred Date: <b>{selected.preferred_date}</b>
              </div>

              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Upload file (image/PDF)</div>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  disabled={uploading}
                  style={{ width: "100%" }}
                />
              </div>

              <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button onClick={uploadAndMarkDone} disabled={uploading || !file}>
                  {uploading ? "Uploading..." : "Upload & Mark Done"}
                </button>

                <button
                  onClick={() => {
                    setSelected(null);
                    setFile(null);
                    setMsg("");
                  }}
                  disabled={uploading}
                >
                  Close
                </button>
              </div>

              <div style={{ marginTop: 10, opacity: 0.72, fontSize: 12, lineHeight: 1.4 }}>
                This sets <b>appointment_steps.xray_status = uploaded</b>.
              </div>

              <div style={{ marginTop: 8, opacity: 0.6, fontSize: 12 }}>
                Storage bucket used: <b>{BUCKET}</b>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const styles = {
  input: {
    width: 280,
    maxWidth: "100%",
    padding: "10px 12px",
    borderRadius: 12,
    outline: "none",
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.10)",
    color: "inherit",
  },
};
