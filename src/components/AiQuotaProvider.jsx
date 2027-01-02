import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Coins, KeyRound, RefreshCcw, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import api, {
  AI_AUTH_CLEARED_EVENT,
  AI_AUTH_READY_EVENT,
  AI_PERSONAL_REQUEST_FAILED_EVENT,
  AI_QUOTA_UPDATED_EVENT,
  AI_SETTINGS_CHANGED_EVENT,
  setApiAiSource,
} from "../utils/apiClient";
import {
  AI_DEFAULT_COSTS,
  AI_FEATURE_LABELS,
  AI_FEATURES,
  AiQuotaContext,
  canonicalAiFeature,
  getAiCreditPolicy,
  useAiQuota,
} from "../utils/aiQuota";
import { toast } from "../utils/toast";

const LOW_CREDIT_THRESHOLD = 15;
const AI_SETTINGS_PATH = "/settings?section=data-security&ai=";

function finiteNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeCosts(value, previous = {}) {
  const source = value && typeof value === "object" ? value : {};
  const next = { ...AI_DEFAULT_COSTS, ...previous };

  Object.entries(source).forEach(([feature, rawCost]) => {
    const canonical = canonicalAiFeature(feature);
    const cost = finiteNumber(
      rawCost && typeof rawCost === "object"
        ? rawCost.cost ?? rawCost.credits
        : rawCost,
    );
    if (Object.values(AI_FEATURES).includes(canonical) && cost !== null && cost >= 0) {
      next[canonical] = cost;
    }
  });

  return next;
}

function normalizeQuota(value, previous = null) {
  const envelope = value && typeof value === "object" ? value : {};
  const source = envelope.quota && typeof envelope.quota === "object"
    ? envelope.quota
    : envelope;
  const limit = finiteNumber(source.limit) ?? previous?.limit ?? null;
  const reserved = finiteNumber(source.reserved) ?? previous?.reserved ?? 0;
  const remaining = finiteNumber(source.remaining) ?? previous?.remaining ?? null;
  let used = finiteNumber(source.used);

  if (used === null) {
    used = limit !== null && remaining !== null
      ? Math.max(0, limit - remaining - Math.max(0, reserved))
      : previous?.used ?? null;
  }

  const sourceCosts = source.costs
    || source.featureCosts
    || source.costMap
    || source.features
    || envelope.costs
    || envelope.featureCosts;

  const billingSource = source.source || envelope.source || previous?.source;
  if (limit === null && remaining === null && !sourceCosts && !previous && !billingSource) {
    return null;
  }

  return {
    source: billingSource === "personal" ? "personal" : "app",
    personalAllowed: source.personalAllowed ?? envelope.personalAllowed ?? previous?.personalAllowed,
    limit,
    used,
    reserved,
    remaining,
    periodStart: source.periodStart || previous?.periodStart || null,
    resetAt: source.resetAt || previous?.resetAt || null,
    costs: normalizeCosts(sourceCosts, previous?.costs),
    features: sourceCosts ? Object.keys(sourceCosts).map(canonicalAiFeature) : previous?.features || [],
  };
}

function formatResetDate(value) {
  if (!value) return "the next UTC month";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "the next UTC month";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

export function AiQuotaProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [quota, setQuota] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestSequenceRef = useRef(0);
  const lowCreditToastRef = useRef("");

  const clear = useCallback(() => {
    requestSequenceRef.current += 1;
    setApiAiSource("");
    if (lowCreditToastRef.current) toast.dismiss(lowCreditToastRef.current);
    lowCreditToastRef.current = "";
    toast.dismiss("ai-personal-request-failed");
    setQuota(null);
    setLoading(false);
    setError("");
  }, []);

  const refresh = useCallback(async () => {
    if (!localStorage.getItem("prepmatrix_auth_token")) {
      clear();
      return null;
    }

    const requestId = ++requestSequenceRef.current;
    setLoading(true);
    try {
      const payload = await api.getAiQuota();
      if (requestId !== requestSequenceRef.current) return null;
      const source = payload?.quota?.source || payload?.source;
      if (source === "app" || source === "personal") setApiAiSource(source);
      setQuota((current) => normalizeQuota(payload, current));
      setError("");
      return payload;
    } catch (requestError) {
      if (requestId !== requestSequenceRef.current) return null;
      if (requestError?.status === 401 || requestError?.code === "STALE_AUTH_REQUEST") {
        clear();
      } else {
        setError(requestError instanceof Error ? requestError.message : "AI credits could not be refreshed.");
      }
      return null;
    } finally {
      if (requestId === requestSequenceRef.current) setLoading(false);
    }
  }, [clear]);

  useEffect(() => {
    const handleQuotaUpdate = (event) => {
      if (!localStorage.getItem("prepmatrix_auth_token")) return;
      // An action started before a settings change may finish afterwards.
      setQuota((current) => (
        current?.source && event.detail?.source && current.source !== event.detail.source
          ? current
          : normalizeQuota(event.detail, current)
      ));
      setError("");
      if (event.detail?.partial) refresh();
    };
    const handleSettingsChange = (event) => {
      toast.dismiss("ai-personal-request-failed");
      const source = event.detail?.source;
      if (source === "app" || source === "personal") {
        setApiAiSource(source);
        setQuota((current) => normalizeQuota({ source }, current));
        // Other tabs re-read their authenticated account. No keys or settings are stored.
        try { localStorage.setItem(AI_SETTINGS_CHANGED_EVENT, String(Date.now())); } catch { /* storage disabled */ }
      }
      refresh();
    };
    const handleStorage = (event) => {
      if (event.key === AI_SETTINGS_CHANGED_EVENT) {
        window.dispatchEvent(new CustomEvent(AI_SETTINGS_CHANGED_EVENT));
      }
    };
    const handlePersonalFailure = () => {
      toast.warn("Your personal API request failed.", {
        description: "Check your key or switch to PrepMatrix credits in Settings.",
        actionLabel: "AI settings",
        onAction: () => navigate(AI_SETTINGS_PATH + "app"),
        toastId: "ai-personal-request-failed",
        autoClose: 7500,
      });
    };
    const handleAuthReady = () => {
      clear();
      refresh();
    };

    window.addEventListener(AI_QUOTA_UPDATED_EVENT, handleQuotaUpdate);
    window.addEventListener(AI_SETTINGS_CHANGED_EVENT, handleSettingsChange);
    window.addEventListener(AI_PERSONAL_REQUEST_FAILED_EVENT, handlePersonalFailure);
    window.addEventListener("storage", handleStorage);
    window.addEventListener(AI_AUTH_READY_EVENT, handleAuthReady);
    window.addEventListener(AI_AUTH_CLEARED_EVENT, clear);

    return () => {
      window.removeEventListener(AI_QUOTA_UPDATED_EVENT, handleQuotaUpdate);
      window.removeEventListener(AI_SETTINGS_CHANGED_EVENT, handleSettingsChange);
      window.removeEventListener(AI_PERSONAL_REQUEST_FAILED_EVENT, handlePersonalFailure);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(AI_AUTH_READY_EVENT, handleAuthReady);
      window.removeEventListener(AI_AUTH_CLEARED_EVENT, clear);
    };
  }, [clear, navigate, refresh]);

  useEffect(() => {
    if (localStorage.getItem("prepmatrix_auth_token")) refresh();
  }, [location.key, refresh]);

  useEffect(() => {
    const resetTimestamp = new Date(quota?.resetAt || "").getTime();
    if (!Number.isFinite(resetTimestamp)) return undefined;

    let active = true;
    let timeoutId;
    const maxTimerDelay = 2_147_000_000;
    const schedule = () => {
      if (!active) return;
      const remaining = resetTimestamp - Date.now() + 1000;
      if (remaining > 0) {
        timeoutId = window.setTimeout(schedule, Math.min(remaining, maxTimerDelay));
        return;
      }
      Promise.resolve(refresh()).finally(() => {
        if (active) timeoutId = window.setTimeout(schedule, 60_000);
      });
    };

    schedule();
    return () => {
      active = false;
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [quota?.resetAt, refresh]);

  useEffect(() => {
    const remaining = quota?.remaining;
    const suggestKey = remaining === 0 && quota?.personalAllowed === true;
    // A visible low-balance warning must not suppress the new action at zero.
    const low = quota?.source !== "personal" && Number.isFinite(remaining) && remaining < LOW_CREDIT_THRESHOLD;
    const toastId = !low ? "" : suggestKey ? "ai-credits-add-key" : remaining === 0 ? "ai-credits-empty" : "ai-credits-low";
    if (lowCreditToastRef.current === toastId) return;
    if (lowCreditToastRef.current) toast.dismiss(lowCreditToastRef.current);
    lowCreditToastRef.current = toastId;
    if (!toastId) return;
    toast.warn(`${remaining} AI credit${remaining === 1 ? "" : "s"} left.`, {
      toastId,
      autoClose: suggestKey ? 7500 : 4200,
      ...(suggestKey && {
        description: "Use your own provider’s quota to keep studying.",
        actionLabel: "Add API key",
        onAction: () => navigate(AI_SETTINGS_PATH + "personal"),
      }),
      swipeClassName: "swipe-toast--low-credit",
    });
  }, [navigate, quota?.personalAllowed, quota?.remaining, quota?.source]);

  const value = useMemo(() => ({
    quota,
    loading,
    error,
    ...getAiCreditPolicy(quota),
    refresh,
    clear,
  }), [clear, error, loading, quota, refresh]);

  return <AiQuotaContext.Provider value={value}>{children}</AiQuotaContext.Provider>;
}

export function AiCreditCost({ feature, className = "" }) {
  const { getCost, isPersonal } = useAiQuota();
  const cost = getCost(feature);
  return (
    <span className={`ai-credit-cost ${className}`.trim()}>
      {isPersonal ? <><KeyRound aria-hidden="true" size={13} /> My API key</> : (
        <><Coins aria-hidden="true" size={13} /> {cost} AI credit{cost === 1 ? "" : "s"}</>
      )}
    </span>
  );
}

export function AiCreditIndicator() {
  const { quota, loading, error, isKnown, isPersonal, getCost, refresh } = useAiQuota();
  const low = !isPersonal && isKnown && quota.remaining < LOW_CREDIT_THRESHOLD;
  const empty = low && quota.remaining === 0;
  const SourceIcon = isPersonal ? KeyRound : Coins;
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="ai-credit-indicator" ref={wrapperRef}>
      <button
        aria-expanded={open}
        aria-controls={detailsId}
        aria-haspopup="dialog"
        aria-label={isPersonal ? "My API key is active" : isKnown ? `AI Credits ${quota.remaining}` : "AI Credits balance unavailable"}
        className={`ai-credit-trigger${low ? " is-low" : ""}${empty ? " is-empty" : ""}`}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) refresh();
        }}
        title={isPersonal ? "View AI source" : "View monthly AI credits"}
        type="button"
      >
        <SourceIcon aria-hidden="true" size={17} />
        <span className="ai-credit-trigger-copy" aria-hidden="true">
          <span className="ai-credit-trigger-label">{isPersonal ? "My API key" : "AI Credits"}</span>
          {!isPersonal && <strong>{isKnown ? quota.remaining : "—"}</strong>}
        </span>
      </button>

      {open && (
        <section aria-label={isPersonal ? "AI source" : "Monthly AI credits"} className="ai-credit-popover" id={detailsId} role="dialog">
          <div className="ai-credit-popover-head">
            <div>
              <span>{isPersonal ? "Active AI source" : "Monthly allowance"}</span>
              <strong>{isPersonal ? "My API key" : isKnown ? `${quota.remaining} credits left` : "Balance unavailable"}</strong>
            </div>
            <button aria-label="Close AI details" onClick={() => setOpen(false)} type="button">
              <X aria-hidden="true" size={16} />
            </button>
          </div>

          {isPersonal ? (
            <p className="ai-credit-reset">Requests use your provider’s quota. Your PrepMatrix credits stay available.</p>
          ) : isKnown && (
            <>
              <div className="ai-credit-meter" aria-label={`${quota.remaining} of ${quota.limit} AI credits remaining`}>
                <span style={{ width: `${Math.max(0, Math.min(100, (quota.remaining / Math.max(1, quota.limit)) * 100))}%` }} />
              </div>
              <div className="ai-credit-summary">
                <span><b>{quota.used ?? quota.limit - quota.remaining}</b> used</span>
                <span><b>{quota.reserved || 0}</b> processing</span>
                <span><b>{quota.limit}</b> total</span>
              </div>
              <p className="ai-credit-reset">Resets {formatResetDate(quota.resetAt)}</p>
            </>
          )}

          {(isPersonal || (empty && quota.personalAllowed)) && (
            <Link className="ai-credit-settings-link" onClick={() => setOpen(false)} to={AI_SETTINGS_PATH + (isPersonal ? "manage" : "personal")}>
              <KeyRound aria-hidden="true" size={14} /> {isPersonal ? "Manage API key" : "Add API key"}
            </Link>
          )}

          {error && <p className="ai-credit-error">{error}</p>}

          {!isPersonal && (
            <div className="ai-credit-cost-list">
              <span>Cost per action</span>
              {Object.values(AI_FEATURES).map((feature) => (
                <div key={feature}>
                  <span>{AI_FEATURE_LABELS[feature]}</span>
                  <b>{getCost(feature)}</b>
                </div>
              ))}
            </div>
          )}

          {((!isKnown && !isPersonal) || error) && (
            <button className="ai-credit-refresh" disabled={loading} onClick={refresh} type="button">
              <RefreshCcw aria-hidden="true" className={loading ? "spinner" : ""} size={14} />
              {loading ? "Refreshing…" : isPersonal ? "Refresh AI source" : "Refresh balance"}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
