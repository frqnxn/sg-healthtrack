import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { supabase } from "./lib/supabase";

import DashboardLayout from "./layouts/DashboardLayout";
import DashboardRoot from "./pages/DashboardRoot";
import PatientPage from "./pages/PatientPage";
import AdminPage from "./pages/AdminPage";
import PatientSignupProfile from "./pages/PatientSignupProfile";

import "./styles/clinic.css";

const STAFF_DOMAIN = "@smartguys.com";

function LoginPage({ staffDomain = STAFF_DOMAIN, onLogin, onGoSignup, msg }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    onLogin?.({ email, password });
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo">SG</div>
          <div>
            <div className="auth-title">SG HealthTrack</div>
            <div className="auth-subtitle">Clinic Management System</div>
          </div>
        </div>
        <h2 className="auth-heading">Login</h2>
        <p className="auth-help">Sign in to continue.</p>
        <form onSubmit={handleSubmit} className="auth-form">
          <label className="label">Email</label>
          <input
            className="input"
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <label className="label" style={{ marginTop: 10 }}>
            Password
          </label>
          <input
            className="input"
            placeholder="••••••••"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <button className="auth-btn-primary" type="submit" style={{ marginTop: 14 }}>
            Login
          </button>
          <button
            className="auth-btn-ghost"
            type="button"
            onClick={onGoSignup}
            style={{ marginTop: 10 }}
          >
            Create patient account
          </button>
          {msg && <div className="auth-msg">{msg}</div>}
          <div className="auth-footnote">
            Staff accounts ({staffDomain}) are created by the clinic admin only.
          </div>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [role, setRole] = useState(null);
  const [loadingRole, setLoadingRole] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      setRole(null);
      setMsg("");
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    async function loadRole() {
      if (!session?.user?.id) return;
      setLoadingRole(true);
      setMsg("");
      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .maybeSingle();

      if (error) {
        setMsg(`Failed to load role: ${error.message}`);
        setRole(null);
        setLoadingRole(false);
        return;
      }
      if (!data) {
        const email = (session.user.email || "").trim().toLowerCase();
        if (email.endsWith(STAFF_DOMAIN)) {
          setMsg("No staff profile found. Ask the admin to assign your role in profiles.");
          setRole(null);
        } else {
          setRole("patient");
        }
        setLoadingRole(false);
        return;
      }
      setRole(data.role);
      setLoadingRole(false);
    }
    loadRole();
  }, [session]);

  async function signIn({ email, password }) {
    setMsg("");
    const emailLower = String(email || "").trim().toLowerCase();
    if (!emailLower) return setMsg("Email is required.");
    if (!password) return setMsg("Password is required.");
    const { error } = await supabase.auth.signInWithPassword({
      email: emailLower,
      password,
    });
    if (error) return setMsg(error.message);
    setMsg("Logged in!");
    navigate("/dashboard");
  }

  async function signOut() {
    await supabase.auth.signOut();
    setMsg("");
    setRole(null);
    navigate("/login");
  }

  return (
    <Routes>
      <Route path="/login" element={
        session ? (
          <Navigate to="/dashboard" replace />
        ) : (
          <LoginPage
            staffDomain={STAFF_DOMAIN}
            msg={msg}
            onLogin={signIn}
            onGoSignup={() => { setMsg(""); navigate("/signup"); }}
          />
        )
      } />
      <Route path="/signup" element={
        session ? (
          <Navigate to="/dashboard" replace />
        ) : (
          <PatientSignupProfile
            onDone={() => {
              setMsg("Signup successful. Please login.");
              navigate("/login");
            }}
          />
        )
      } />
      <Route path="/" element={
        !session ? (
          <Navigate to="/login" replace />
        ) : (
          <DashboardLayout session={session} role={role} onLogout={signOut} />
        )
      }>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={
          loadingRole ? (
            <div className="card"><p style={{ margin: 0 }}>Loading role…</p></div>
          ) : (
            <DashboardRoot />
          )
        } />
        <Route path="appointments" element={<PatientPage page="appointments" />} />
        <Route path="medical-process" element={<PatientPage page="process" />} />
        <Route path="lab-tests" element={<PatientPage page="labs" />} />
        <Route path="payments" element={<PatientPage page="payments" />} />
        <Route path="medical-records" element={<PatientPage page="records" />} />
        <Route path="settings" element={<PatientPage page="settings" />} />
        <Route path="admin/appointments" element={<AdminPage page="appointments" />} />
        <Route path="admin/patients" element={<AdminPage page="patients" />} />
        <Route path="admin/companies" element={<AdminPage page="companies" />} />
        <Route path="admin/tools" element={<AdminPage page="tools" />} />
        <Route path="admin/settings" element={<AdminPage page="settings" />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
