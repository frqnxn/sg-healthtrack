// Handles redirect after email confirmation. Supabase sends user here with tokens in URL.
// We let the client process the hash, then redirect to dashboard.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("confirming");

  useEffect(() => {
    let cancelled = false;

    async function handleCallback() {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data?.session) {
        setStatus("redirecting");
        navigate("/dashboard", { replace: true });
      } else {
        navigate("/login", { replace: true });
      }
    }

    handleCallback();
    return () => { cancelled = true; };
  }, [navigate]);

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 400, textAlign: "center" }}>
        <div className="auth-brand" style={{ justifyContent: "center" }}>
          <div className="auth-logo">SG</div>
          <div>
            <div className="auth-title">SG HealthTrack</div>
            <div className="auth-subtitle">Medical Screening</div>
          </div>
        </div>
        <h2 className="auth-heading">
          {status === "confirming" ? "Confirming your email…" : "Taking you to your dashboard…"}
        </h2>
        <p className="auth-help" style={{ marginBottom: 0 }}>
          Please wait a moment.
        </p>
      </div>
    </div>
  );
}
