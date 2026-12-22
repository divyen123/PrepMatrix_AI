import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { HugeiconsIcon } from "@hugeicons/react";
import { ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons";
import {
  ACADEMIC_LEVEL_OPTIONS,
  DEPARTMENT_OPTIONS,
  SCHOOL_CLASS_OPTIONS,
  SENIOR_SECONDARY_STREAM_OPTIONS,
  TRACK_OPTIONS,
  academicProfilePayload,
  isSchoolAcademicLevel,
  isSeniorSecondaryClass,
} from "../utils/academicProfile";
import { getLearnerRoutePolicy } from "../utils/learnerRouting";
import { academicProfileStorageKey } from "../utils/academicProfileScope";
import { authSwitchTarget, safeAuthReturnTo } from "../utils/authReturnTo";
import api from "../utils/apiClient";
import Antigravity from "../components/Antigravity";

const emptyProfile = {
  email: "",
  password: "",
  institutionName: "",
  academicLevel: "Undergraduate / Bachelor's",
  academicTrack: "General",
  schoolStream: "",
  grade: "",
  degree: "",
  department: "Computer Science",
};

function AuthPage({ onLogin }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState(emptyProfile);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  // Derive mode from the current URL path — no prop needed
  const isRegister = location.pathname === "/register";

  const submitLabel = useMemo(
    () => (isRegister ? "Create account" : "Login"),
    [isRegister]
  );

  useEffect(() => {
    setPasswordVisible(false);
    const notice = window.sessionStorage.getItem("prepmatrix_auth_notice");
    if (notice) {
      setMessage(notice);
      window.sessionStorage.removeItem("prepmatrix_auth_notice");
    }
  }, [location.pathname]);

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === "grade" && !isSeniorSecondaryClass(value) ? { schoolStream: "" } : {}),
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    setMessage("");

    if (!form.email.trim() || !form.password.trim()) {
      setMessage("Enter both email and password.");
      return;
    }

    if (isRegister && !form.institutionName.trim()) {
      setMessage("Enter your institution name to personalize PrepMatrix.");
      return;
    }

    if (isRegister && isSchoolAcademicLevel(form) && !form.grade.trim()) {
      setMessage("Choose the learner's exact class.");
      return;
    }

    if (isRegister && isSeniorSecondaryClass(form.grade) && !form.schoolStream.trim()) {
      setMessage("Choose the Class 11/12 stream or subject group.");
      return;
    }

    setIsSubmitting(true);

    try {
      const result = isRegister
        ? await api.register({
            ...form,
            ...academicProfilePayload(form),
            institutionName: form.institutionName.trim(),
          })
        : await api.login({ email: form.email, password: form.password });

      if (isRegister) {
        localStorage.setItem("prepmatrix_wake_mode", "false");
        window.dispatchEvent(new CustomEvent("prepmatrixWakeModeChange", { detail: { enabled: false } }));
      }

      const routePolicy = getLearnerRoutePolicy(result.user);
      if (isRegister && routePolicy.isYoungKidsLearner) {
        try {
          const profileDataId = result.profileContext?.academicProfileId
            || result.profileContext?.dataId
            || "";
          const pinSetupKey = academicProfileStorageKey(
            profileDataId,
            "kids-pin-setup-pending",
          );
          if (pinSetupKey) window.sessionStorage.setItem(pinSetupKey, "true");
          window.sessionStorage.setItem("prepmatrix_kids_pin_setup_pending", "true");
        } catch {
          // The Kids route also derives mandatory setup from the server.
        }
      }
      onLogin(result.user, result.workspace, result.profileContext, {
        initializeDefaultAppearance: isRegister,
      });
      const returnTo = safeAuthReturnTo(location.search);
      navigate(
        returnTo && !routePolicy.isYoungKidsLearner ? returnTo : routePolicy.homeRoute,
        { replace: true },
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="auth-page auth-page--isolated">
      {/* Antigravity particle animation — behind everything via z-index */}
      <div className="auth-particle-layer" aria-hidden="true">
        <Antigravity
          count={300}
          magnetRadius={6}
          ringRadius={7}
          waveSpeed={0.4}
          waveAmplitude={1}
          particleSize={1.5}
          lerpSpeed={0.05}
          color={"#3b98aa"}
          autoAnimate={true}
          particleVariance={1}
        />
      </div>

      {/* Subtle radial glow accents */}
      <div className="auth-glow auth-glow-top" aria-hidden="true" />
      <div className="auth-glow auth-glow-bottom" aria-hidden="true" />

      {/* Brand lockup */}
      <div className="auth-brand-lockup" aria-label="PrepMatrix">
        <span className="auth-logo-mark" aria-hidden="true">P</span>
        <h1>PrepMatrix</h1>
      </div>

      {/* Card — expands to 2-col for register */}
      <article className={`auth-card auth-card--v2${isRegister ? " auth-card--register" : ""}`}>
        <div className="auth-copy">
          <h2>{isRegister ? "Create your study profile" : "Welcome back"}</h2>
          {!isRegister && <p>Sign in to continue your personalised study journey.</p>}
        </div>

        <form className="auth-form auth-form--v2" onSubmit={handleSubmit}>
          {/* ── Login fields (always shown, stacked single-column) ── */}
          <div className="auth-fields-base">
            <label className="field-stack">
              Email address
              <input
                autoFocus
                autoComplete="email"
                onChange={(event) => updateField("email", event.target.value)}
                placeholder="student@example.com"
                type="email"
                value={form.email}
              />
            </label>

            <div className="field-stack">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-password-field">
                <input
                  id="auth-password"
                  onChange={(event) => updateField("password", event.target.value)}
                  placeholder="Enter password"
                  type={!isRegister && passwordVisible ? "text" : "password"}
                  value={form.password}
                />
                {!isRegister && (
                  <button
                    type="button"
                    className="auth-password-eye"
                    aria-label={passwordVisible ? "Hide password" : "Show password"}
                    aria-pressed={passwordVisible}
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    <HugeiconsIcon icon={passwordVisible ? ViewOffIcon : ViewIcon} size={18} strokeWidth={1.85} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* ── Register-only fields (2-column grid, animated in) ── */}
          {isRegister && (
            <div className="auth-fields-register">
              <label className="field-stack auth-field-full">
                Institution name
                <input
                  onChange={(event) => updateField("institutionName", event.target.value)}
                  placeholder="School or college name"
                  value={form.institutionName}
                />
              </label>

              <label className="field-stack">
                Academic stage
                <select
                  onChange={(event) => updateField("academicLevel", event.target.value)}
                  value={form.academicLevel}
                >
                  {ACADEMIC_LEVEL_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>

              <label className="field-stack">
                Board / curriculum / field
                <select
                  onChange={(event) => updateField("academicTrack", event.target.value)}
                  value={form.academicTrack}
                >
                  {TRACK_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>

              {isSchoolAcademicLevel(form.academicLevel) ? (
                <label className={`field-stack${isSeniorSecondaryClass(form.grade) ? "" : " auth-field-full"}`}>
                  Exact class
                  <select
                    onChange={(event) => updateField("grade", event.target.value)}
                    required
                    value={form.grade}
                  >
                    <option value="">Choose class</option>
                    {SCHOOL_CLASS_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="field-stack auth-field-full">
                  Degree / qualification
                  <input
                    onChange={(event) => updateField("degree", event.target.value)}
                    placeholder="e.g. B.Tech IT, MBBS, LLB, M.Sc"
                    value={form.degree}
                  />
                </label>
              )}

              {isSchoolAcademicLevel(form.academicLevel) && isSeniorSecondaryClass(form.grade) ? (
                <label className="field-stack" htmlFor="registration-senior-stream-options">
                  Stream / subject group
                  <select
                    id="registration-senior-stream-options"
                    onChange={(event) => updateField("schoolStream", event.target.value)}
                    required
                    value={form.schoolStream}
                  >
                    <option disabled value="">Choose stream / subject group</option>
                    {SENIOR_SECONDARY_STREAM_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              ) : null}

              {!isSchoolAcademicLevel(form.academicLevel) && (
                <label className="field-stack auth-field-full">
                  Department / specialization
                  <select
                    onChange={(event) => updateField("department", event.target.value)}
                    value={form.department}
                  >
                    {DEPARTMENT_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {message && <p className="auth-message">{message}</p>}

          <button
            aria-busy={isSubmitting}
            className={`auth-submit-btn${isSubmitting ? " is-loading" : ""}`}
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting && <span aria-hidden="true" className="auth-submit-spinner" />}
            <span>{isSubmitting ? (isRegister ? "Creating account..." : "Logging in...") : submitLabel}</span>
          </button>
        </form>

        <div className="auth-switch">
          {isRegister ? (
            <span>Already have a profile? <Link to={authSwitchTarget("/login", location.search)}>Login</Link></span>
          ) : (
            <span>New to PrepMatrix? <Link to={authSwitchTarget("/register", location.search)}>Create account</Link></span>
          )}
        </div>
      </article>
    </section>
  );
}

export default AuthPage;
