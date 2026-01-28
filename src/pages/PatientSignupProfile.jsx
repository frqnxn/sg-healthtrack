// src/pages/PatientSignupProfile.jsx
import { useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const STAFF_DOMAIN = "@smartguys.com";

function calcAge(birthDateStr) {
  if (!birthDateStr) return "";
  const birth = new Date(birthDateStr);
  if (Number.isNaN(birth.getTime())) return "";
  const today = new Date();

  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age < 0 ? "" : age;
}

export default function PatientSignupProfile({ onDone, onGoLogin }) {
  // auth
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // patient info
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [gender, setGender] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [civilStatus, setCivilStatus] = useState("");
  const [address, setAddress] = useState("");
  const [contactNo, setContactNo] = useState("");

  // ui
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const age = useMemo(() => calcAge(birthDate), [birthDate]);

  function validate() {
    const e = email.trim().toLowerCase();
    if (!e) return "Email is required.";
    if (!password) return "Password is required.";
    if (e.endsWith(STAFF_DOMAIN)) return `Staff accounts (${STAFF_DOMAIN}) are created by the admin only.`;

    if (!fullName.trim()) return "Full name is required.";
    if (!gender) return "Gender is required.";
    if (!birthDate) return "Birth date is required.";
    if (age === "" || age < 0) return "Birth date is invalid.";
    if (!civilStatus) return "Civil status is required.";
    if (!address.trim()) return "Address is required.";
    if (!contactNo.trim()) return "Contact no. is required.";

    return null;
  }

  async function handleSignup(e) {
    e.preventDefault();
    setMsg("");

    const v = validate();
    if (v) return setMsg(v);

    setLoading(true);

    const emailLower = email.trim().toLowerCase();

    const meta = {
      role: "patient",
      full_name: fullName.trim(),
      company: company.trim() || null,
      gender,
      birth_date: birthDate,
      age: typeof age === "number" ? age : null,
      civil_status: civilStatus,
      address: address.trim(),
      contact_no: contactNo.trim(),
    };

    const redirectTo = `${window.location.origin}/login`;

    const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
      email: emailLower,
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: meta,
      },
    });

    if (signUpErr) {
      setLoading(false);
      return setMsg(signUpErr.message);
    }

    const hasSessionNow = !!signUpData?.session;
    setLoading(false);

    if (hasSessionNow) {
      setMsg("Signup successful! Redirecting…");
      onDone?.();
      return;
    }

    setMsg(
      "Account created!\n\n" +
        "Please confirm your email to activate your account.\n\n" +
        "1) Check Inbox / Spam / Promotions\n" +
        "2) Click the confirmation link\n" +
        "3) Then login\n\n" +
        "If you didn’t receive the email, click “Resend Confirmation Email”."
    );
  }

  async function resendConfirmation() {
    setMsg("");
    const emailLower = email.trim().toLowerCase();
    if (!emailLower) return setMsg("Please enter your email first.");

    setLoading(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: emailLower,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });
    setLoading(false);

    if (error) return setMsg("Failed to resend confirmation email: " + error.message);

    setMsg(
      "Confirmation email resent!\n\n" +
        "Please check Inbox / Spam / Promotions. After confirming, return to login."
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 860 }}>
        <div className="auth-brand">
          <div className="auth-logo">SG</div>
          <div>
            <div className="auth-title">SG HealthTrack</div>
            <div className="auth-subtitle">Clinic Management System</div>
          </div>
        </div>

        <h2 className="auth-heading">Create Patient Account</h2>
        <p className="auth-help">
          Create your account and fill out patient information for organized records.
        </p>

        <form onSubmit={handleSignup} className="auth-form">
          {/* Top (email/password) */}
          <div style={grid2}>
            <div>
              <label className="label">Email</label>
              <input
                className="input"
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>

            <div>
              <label className="label">Password</label>
              <input
                className="input"
                placeholder="••••••••"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>

          <div className="auth-footnote" style={{ marginTop: 10 }}>
            Staff accounts ({STAFF_DOMAIN}) are created by the clinic admin only.
          </div>

          <div style={{ height: 10 }} />

          {/* Patient info */}
          <div style={grid2}>
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="label">Full name</label>
              <input
                className="input"
                placeholder="Juan Dela Cruz"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div>
              <label className="label">Company (optional)</label>
              <input
                className="input"
                placeholder="Company name"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </div>

            <div>
              <label className="label">Contact no.</label>
              <input
                className="input"
                placeholder="09XXXXXXXXX"
                value={contactNo}
                onChange={(e) => setContactNo(e.target.value)}
              />
            </div>
          </div>

          <div style={grid3}>
            <div>
              <label className="label">Gender</label>
              <select className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">Select…</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </div>

            <div>
              <label className="label">Birth date</label>
              <input
                className="input"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />
            </div>

            <div>
              <label className="label">Age</label>
              <input className="input" value={age === "" ? "" : String(age)} readOnly />
              <div style={{ fontSize: 12, opacity: 0.7, marginTop: 6 }}>Auto-calculated</div>
            </div>
          </div>

          <div style={grid2}>
            <div>
              <label className="label">Civil status</label>
              <select
                className="input"
                value={civilStatus}
                onChange={(e) => setCivilStatus(e.target.value)}
              >
                <option value="">Select…</option>
                <option value="single">Single</option>
                <option value="married">Married</option>
                <option value="widowed">Widowed</option>
                <option value="separated">Separated</option>
              </select>
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <label className="label">Address</label>
              <input
                className="input"
                placeholder="Complete address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
          </div>

          {msg && <div className="auth-msg" style={{ whiteSpace: "pre-wrap" }}>{msg}</div>}

          <button
            className="auth-btn-primary"
            type="submit"
            disabled={loading}
            style={{ marginTop: 12 }}
          >
            {loading ? "Creating account..." : "Create Patient Account"}
          </button>

          <button
            className="auth-btn-ghost"
            type="button"
            onClick={resendConfirmation}
            disabled={loading}
            style={{ marginTop: 10 }}
          >
            Resend Confirmation Email
          </button>

          <button
            className="auth-btn-ghost"
            type="button"
            onClick={() => (onGoLogin ?? onDone)?.()}
            disabled={loading}
            style={{ marginTop: 10 }}
          >
            Already have an account? Login
          </button>
        </form>
      </div>
    </div>
  );
}

const grid2 = {
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: 12,
};

const grid3 = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  gap: 12,
  marginTop: 12,
};
