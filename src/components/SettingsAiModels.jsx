import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, CircleCheck, Eye, EyeOff, Info, KeyRound, Save } from "lucide-react";
import api, { AI_SETTINGS_CHANGED_EVENT } from "../utils/apiClient";
import WarmTooltip, { WarmTooltipGroup } from "./WarmTooltip";

const PROVIDERS = { groq: "Groq", gemini: "Google Gemini" };
const modelValue = ({ provider, id }) => `${provider}/${id}`;
const GEMINI_PAUSE = "Google restricts Gemini in apps used by students under 18.";

function hintSide(trigger) {
  // Keep other options visible when the viewport has space beside the menu.
  const { left, right, top } = trigger.getBoundingClientRect();
  const spaceRight = window.innerWidth - right;
  if (Math.max(left, spaceRight) >= 256) return left > spaceRight ? "left" : "right";
  return top < 80 ? "bottom" : "top";
}

function GeminiHint({ children, disabled }) {
  return (
    <WarmTooltip
      className="settings-ai-hint-target"
      content={<span className="settings-ai-hint">{GEMINI_PAUSE}</span>}
      side={hintSide}
      disabled={disabled}
      delay={140}
      longPress={0}
      size="sm"
      inkColor="var(--text)"
      surfaceColor="var(--settings-ai-popup)"
    >
      {children}
    </WarmTooltip>
  );
}

// Browser-native option menus cannot reliably show help on a disabled option.
function AiPicker({ label, choices, value, onChange, disabled = false }) {
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const [side, setSide] = useState("");
  const selected = choices.findIndex(choice => choice.value === value);
  const open = Boolean(side);

  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!root.current?.contains(event.target)) setSide("");
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function show() {
    const rect = trigger.current.getBoundingClientRect();
    setSide(rect.top > window.innerHeight - rect.bottom ? "above" : "below");
  }

  function close() {
    setSide("");
    trigger.current.focus({ preventScroll: true });
  }

  function choose(choice) {
    if (disabled || choice.disabled) return;
    if (choice.value !== value) onChange(choice.value);
    close();
  }

  function handleKeys(event) {
    if (disabled || event.altKey || event.metaKey || event.ctrlKey) return;
    const { key } = event;
    const options = [...list.current.querySelectorAll('[role="option"]')];
    const index = options.indexOf(event.target);
    if (key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (index >= 0 && (key === "Enter" || key === " ")) {
      event.preventDefault();
      choose(choices[index]);
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
      event.preventDefault();
      if (!open) show();
      const from = index < 0 ? selected : index;
      const next = key === "Home" ? 0 : key === "End" ? options.length - 1
        : Math.min(options.length - 1, Math.max(0, from + (key === "ArrowDown" ? 1 : -1)));
      // Wait for the list to become visible before focusing a keyboard target.
      requestAnimationFrame(() => options[next]?.focus({ preventScroll: false }));
    }
  }

  return (
    <div className="field-stack settings-ai-picker" ref={root} onKeyDown={handleKeys}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSide(""); }}>
      <span id={id + "-label"}>{label}</span>
      <button ref={trigger} type="button" role="combobox" aria-labelledby={id + "-label"}
        aria-expanded={open} aria-controls={id} disabled={disabled}
        onClick={() => open ? close() : show()}>
        <span>{choices[selected]?.label}</span>
        <ChevronDown aria-hidden="true" size={15} />
      </button>
      <div ref={list} id={id} className="settings-ai-list" data-side={side} role="listbox"
        aria-labelledby={id + "-label"} hidden={!open}>
        <WarmTooltipGroup travel={0}>
          {choices.map((choice, index) => {
            const paused = choice.disabled && choice.provider === "gemini";
            const row = (
              <span
                role="option"
                tabIndex={-1}
                aria-selected={index === selected}
                aria-label={choice.group ? choice.group + " · " + choice.label : choice.label}
                aria-disabled={Boolean(choice.disabled)}
                aria-description={paused ? GEMINI_PAUSE : undefined}
                onClick={choice.disabled ? undefined : () => choose(choice)}
              >
                <span>{choice.label}</span>
                {paused ? <Info aria-hidden="true" size={14} /> : index === selected && <Check aria-hidden="true" size={14} />}
              </span>
            );
            return (
              <div key={choice.value} role="presentation">
                {choice.group && choices[index - 1]?.group !== choice.group && (
                  <div className="settings-ai-group" aria-hidden="true">{choice.group}</div>
                )}
                {paused ? <GeminiHint disabled={!open}>{row}</GeminiHint> : row}
              </div>
            );
          })}
        </WarmTooltipGroup>
      </div>
    </div>
  );
}

function modelLabel({ id, roles = [], available }) {
  const labels = [];
  if (roles.some(role => role.endsWith("default"))) labels.push("Default");
  if (roles.some(role => role.endsWith("fallback"))) labels.push("Fallback");
  if (roles.includes("Transcription only")) labels.push("Transcription only");
  else if (available === false) labels.push("Unavailable");
  return [id, ...labels].join(" · ");
}

function ModelPicker({ models, value, onChange, needsKey }) {
  const choices = [{ value: "", label: needsKey ? "Verify your key first" : "Automatic (recommended)" }];
  if (value && !models.some(item => modelValue(item) === value)) {
    choices.push({ value, label: value + " · Unavailable", disabled: true });
  }
  for (const [provider, group] of Object.entries(PROVIDERS)) {
    for (const item of models.filter(model => model.provider === provider)) {
      choices.push({ provider, group, value: modelValue(item), label: modelLabel(item), disabled: item.available === false });
    }
  }
  return <AiPicker label="Preferred model" choices={choices} value={value} disabled={needsKey} onChange={onChange} />;
}

function ModelDetails({ models }) {
  return (
    <details className="settings-ai-catalog">
      <summary>Model roles and availability ({models.length})</summary>
      <WarmTooltipGroup travel={0}>
        <ul>
          {models.map(item => {
            const paused = item.provider === "gemini" && item.available === false;
            const row = (
              <span className="settings-ai-model-row" tabIndex={paused ? 0 : undefined}
                aria-description={paused ? GEMINI_PAUSE : undefined}>
                <span>{PROVIDERS[item.provider]} · {item.id}</span>
                <span>
                  {[...(item.roles || []), item.available === false && "Unavailable"].filter(Boolean).join(" · ")}
                  {paused && <Info aria-hidden="true" size={13} />}
                </span>
              </span>
            );
            return <li key={modelValue(item)}>{paused ? <GeminiHint>{row}</GeminiHint> : row}</li>;
          })}
        </ul>
      </WarmTooltipGroup>
    </details>
  );
}

function settingsError(reason, fallback) {
  if (reason.status === 429) return "Too many attempts. Wait a minute and retry.";
  switch (reason.code) {
    case "AI_KEY_NO_MODELS": return "This key has no compatible models. Try another key.";
    case "AI_KEY_VERIFY_FAILED": return "Couldn’t reach the provider. Please retry in a moment.";
    case "AI_KEY_INVALID": return "Check the provider, key and its permissions, then retry.";
    case "AI_SETTINGS_CHANGED": return "Your AI settings changed. Reload the page and retry.";
    case "AI_SETTINGS_MODEL": return "Select an available model or Automatic.";
    case "AI_PERSONAL_KEY_UNAVAILABLE": return "Reconnect your key or switch to PrepMatrix AI.";
    default: return fallback;
  }
}

function initialModel(settings, source) {
  return settings.source === source && settings.model
    ? modelValue({ provider: settings.provider, id: settings.model })
    : "";
}

export function AiModelForm({ initial, intent }) {
  const id = useId();
  const [saved, setSaved] = useState(initial);
  const hasPersonalAccess = saved.personalAllowed && saved.keyStorageAvailable;
  const geminiRestricted = !saved.geminiPersonalAllowed;
  const [source, setSource] = useState(() => {
    if (intent === "app") return "app";
    if ((intent === "personal" || (intent === "manage" && initial.key)) && hasPersonalAccess) return "personal";
    return initial.source;
  });
  const [provider, setProvider] = useState(saved.key?.provider || "groq");
  const [model, setModel] = useState(() => initialModel(initial, source));
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [verifiedModels, setVerifiedModels] = useState(null);
  const [replacing, setReplacing] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const personal = source === "personal";
  const stored = !replacing && saved.key;
  const models = personal ? stored?.models || verifiedModels || [] : saved.models;
  const selected = models.find(item => modelValue(item) === model);
  const needsKey = personal && !stored && !verifiedModels;
  const changed = source !== saved.source || model !== initialModel(saved, source) || verifiedModels;
  const canSave = changed && !needsKey && (!personal || (hasPersonalAccess && !(geminiRestricted && provider === "gemini")))
    && (!model || (selected && selected.available !== false));

  function clearFeedback() {
    setError("");
    setNotice("");
  }

  function resetDraft(settings, nextSource, editKey = false) {
    clearFeedback();
    setSource(nextSource);
    setProvider(editKey ? (geminiRestricted ? "groq" : provider) : settings.key?.provider || "groq");
    setModel(editKey ? "" : initialModel(settings, nextSource));
    setVerifiedModels(null);
    setApiKey("");
    setShowKey(false);
    setReplacing(editKey);
    setConfirm("");
  }

  async function verify() {
    clearFeedback();
    setShowKey(false);
    setBusy("verify");
    try {
      const result = await api.verifyAiKey({ provider, apiKey: apiKey.trim() });
      if (!result.models?.length) {
        setError("This key has no compatible models. Try another key.");
        return;
      }
      setVerifiedModels(result.models);
    } catch (reason) {
      setError(settingsError(reason, "Couldn’t verify the key. Check your provider and key, then retry."));
    } finally {
      setBusy("");
    }
  }

  async function save(remove = false) {
    clearFeedback();
    setBusy(remove ? "remove" : "save");
    try {
      const updated = remove ? await api.removeAiKey(saved.revision) : await api.saveAiSettings({
        revision: saved.revision,
        source,
        provider: personal ? provider : selected?.provider || "",
        model: selected?.id || "",
        ...(personal && verifiedModels ? { apiKey: apiKey.trim() } : {}),
      });
      setSaved(updated);
      resetDraft(updated, updated.source);
      setNotice(remove ? "API key removed." : "AI settings saved.");
      window.dispatchEvent(new CustomEvent(AI_SETTINGS_CHANGED_EVENT, {
        detail: { source: updated.source },
      }));
    } catch (reason) {
      setError(settingsError(reason, remove ? "Couldn’t remove the key. Please retry." : "Couldn’t save your AI settings. Please retry."));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <fieldset className="settings-ai-fields" disabled={Boolean(busy || confirm)}>
        <div className="settings-ai-options">
          <div className="field-stack">
            <span id={id + "-source"}>AI source</span>
            <div className="settings-ai-switch" role="radiogroup" aria-labelledby={id + "-source"}>
              {["app", "personal"].map(option => (
                <label key={option}>
                  <input
                    checked={source === option}
                    disabled={option === "personal" && !hasPersonalAccess}
                    name={id}
                    onChange={() => resetDraft(saved, option)}
                    type="radio"
                    value={option}
                  />
                  <span>{option === "app" ? "PrepMatrix AI" : "My API Key"}</span>
                </label>
              ))}
            </div>
          </div>
          <ModelPicker
            models={models}
            needsKey={needsKey}
            onChange={value => { clearFeedback(); setModel(value); }}
            value={model}
          />
        </div>

        {models.length > 0 && <ModelDetails key={source} models={models} />}

        {needsKey && hasPersonalAccess && (
          <div className="settings-ai-entry">
            <AiPicker
              label="Provider"
              value={provider}
              choices={Object.entries(PROVIDERS).map(([value, label]) => ({
                value, label, provider: value, disabled: value === "gemini" && geminiRestricted,
              }))}
              onChange={value => {
                clearFeedback();
                setProvider(value);
                setApiKey("");
                setShowKey(false);
              }}
            />
            <div className="field-stack">
              <span><label htmlFor={id + "-key"}>API key</label></span>
              <div className="settings-ai-secret">
                <input
                  autoCapitalize="none"
                  autoComplete="off"
                  id={id + "-key"}
                  onChange={event => { clearFeedback(); setApiKey(event.target.value); }}
                  onKeyDown={event => {
                    if (event.key === "Enter" && apiKey.trim()) {
                      event.preventDefault();
                      verify();
                    }
                  }}
                  placeholder={`Paste your ${PROVIDERS[provider]} key`}
                  spellCheck={false}
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                />
                <button type="button" aria-label={showKey ? "Hide API key" : "Show API key"} onClick={() => setShowKey(!showKey)}>
                  {showKey ? <EyeOff aria-hidden="true" size={15} /> : <Eye aria-hidden="true" size={15} />}
                </button>
              </div>
            </div>
            <button type="button" disabled={!apiKey.trim()} onClick={verify}>
              {busy === "verify" ? "Verifying…" : "Verify"}
            </button>
          </div>
        )}

        {((personal && !needsKey) || (!hasPersonalAccess && stored)) && (
          <div className="settings-ai-key">
            <span role="status">
              <CircleCheck aria-hidden="true" size={15} />
              {verifiedModels ? "Verified" : "Saved"} · {PROVIDERS[provider]} · ••••{stored?.last4 || apiKey.trim().slice(-4)}
            </span>
            {hasPersonalAccess && (
              <button type="button" onClick={() => resetDraft(saved, source, true)}>
                {stored ? "Replace key" : "Change key"}
              </button>
            )}
            {stored && <button type="button" onClick={() => { clearFeedback(); setConfirm("remove"); }}>Remove</button>}
          </div>
        )}

        {!hasPersonalAccess && (
          <p className="settings-ai-note">
            {saved.needsProfileAge ? (
              <>Personal keys require age 18+. Add your age in <Link to="/settings?section=profile">Profile &amp; Information</Link>.</>
            ) : !saved.personalAllowed
              ? "Personal keys are available on adult profiles only (18+)."
              : "Personal keys are unavailable until the server has secure key storage."}
          </p>
        )}
        {personal && hasPersonalAccess && geminiRestricted && provider === "gemini" && (
          <p className="settings-ai-note">{GEMINI_PAUSE} Replace your key or switch to PrepMatrix AI.</p>
        )}

        {!confirm && (
          <div className="settings-ai-footer">
            <p className="settings-ai-note">
              {personal
                ? "We encrypt saved keys. Your provider receives your prompts and files. Its limits and charges apply. You keep your PrepMatrix credits."
                : model
                  ? "Compatible tasks use your preferred model. PrepMatrix credits apply."
                  : "PrepMatrix chooses a model for each task and uses your monthly credits."}
            </p>
            {replacing && saved.key && (
              <button type="button" onClick={() => resetDraft(saved, source)}>Cancel</button>
            )}
            {!needsKey && (
              <button
                type="button"
                disabled={!canSave}
                onClick={() => replacing && saved.key ? setConfirm("replace") : save()}
              >
                <Save aria-hidden="true" size={14} />
                {busy === "save" ? "Saving…" : "Save changes"}
              </button>
            )}
          </div>
        )}
      </fieldset>
      {confirm && (
        <div
          aria-labelledby={id + "-confirm"}
          className="settings-ai-footer"
          onKeyDown={event => { if (event.key === "Escape" && !busy) setConfirm(""); }}
          role="alertdialog"
        >
          <p id={id + "-confirm"} className="settings-ai-note">
            {confirm === "remove"
              ? "Remove this key? Future requests will use PrepMatrix credits."
              : `Replace the saved key ending in ${saved.key.last4}? Future requests will use the new key.`}
          </p>
          <button type="button" autoFocus disabled={Boolean(busy)} onClick={() => setConfirm("")}>Cancel</button>
          <button type="button" disabled={Boolean(busy)} onClick={() => save(confirm === "remove")}>
            {confirm === "remove" ? "Remove key" : "Replace key"}
          </button>
        </div>
      )}
      {error && <p className="settings-ai-note is-error" role="alert">{error}</p>}
      {notice && <p className="settings-ai-note" role="status">{notice}</p>}
    </>
  );
}

export default function SettingsAiModels({ intent }) {
  const headingRef = useRef(null);
  const [settings, setSettings] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    api.getAiSettings().then(data => {
      if (!ignore) {
        if (Array.isArray(data?.models)) setSettings(data);
        else setFailed(true);
      }
    }).catch(() => { if (!ignore) setFailed(true); });
    return () => { ignore = true; };
  }, [attempt]);

  useEffect(() => {
    if (!["personal", "app", "manage"].includes(intent)) return;
    const frame = requestAnimationFrame(() => {
      headingRef.current?.scrollIntoView({ block: "start" });
      headingRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [intent]);

  return (
    <section className="settings-ai-models" aria-labelledby="ai-models-heading">
      <h3 id="ai-models-heading" ref={headingRef} tabIndex={-1}>
        <KeyRound className="status-warning" aria-hidden="true" size={20} /> AI Models &amp; API Keys
      </h3>
      {settings
        ? <AiModelForm initial={settings} intent={intent} />
        : failed ? (
          <div className="settings-ai-footer">
            <p className="settings-ai-note" role="alert">Couldn’t load AI settings.</p>
            <button type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Retry</button>
          </div>
        ) : <p className="settings-ai-note" role="status">Loading AI settings…</p>}
    </section>
  );
}
