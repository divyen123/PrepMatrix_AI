import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Save, Shield, Palette, User, Check, Settings2, Download, Upload, Trash2, Volume2, Mic, Image as ImageIcon, Lock, Eye, EyeOff, ArrowLeft, ArrowRight, Pencil, BellRing, X, RefreshCw } from "lucide-react";
import api from "../utils/apiClient";
import KidsPerformanceSettings from "../components/kids/KidsPerformanceSettings";
import SettingsDataInfo from "../components/SettingsDataInfo";
import SettingsAiModels from "../components/SettingsAiModels";
import SettingsProfileInfo from "../components/SettingsProfileInfo";
import SettingsActionAlertsInfo from "../components/SettingsActionAlertsInfo";
import AssistantVoiceSticker from "../components/AssistantVoiceSticker";
import SettingsAcademicChangeDialog from "../components/SettingsAcademicChangeDialog";
import SettingsClearDataDialog from "../components/SettingsClearDataDialog";
import SquishSwitch from "../components/SquishSwitch";
import SloshGauge from "../components/SloshGauge";
import CometDial from "../components/CometDial";
import WakeSlider from "../components/WakeSlider";
import { useAiQuota } from "../utils/aiQuota";
import {
  DEFAULT_GOAL_REMINDER_DATA,
  DEFAULT_GOAL_REMINDER_SETTINGS,
  normalizePlannerData,
  normalizePlannerSettings,
} from "../utils/goalReminderStore";
import {
  ACADEMIC_LEVEL_OPTIONS,
  DEPARTMENT_OPTIONS,
  SCHOOL_CLASS_OPTIONS,
  SENIOR_SECONDARY_STREAM_OPTIONS,
  TRACK_OPTIONS,
  academicProfilePayload,
  isSchoolAcademicLevel,
  isSeniorSecondaryClass,
  normalizeAcademicProfile,
} from "../utils/academicProfile";
import {
  buildSettingsAcademicSaveProfile,
  createSettingsAcademicDrafts,
  getSettingsAcademicProfileChanges,
  getActiveSettingsAcademicDraft,
  hydrateSettingsAcademicDrafts,
  switchSettingsAcademicStage,
  updateSettingsAcademicDraft,
} from "../utils/settingsAcademicDrafts";
import { getAcademicProfileSlots } from "../utils/academicProfileSlots";
import {
  ACADEMIC_PROFILE_DISPLAY_NAME_MAX_LENGTH,
  getAcademicProfileDisplayName,
  validateAcademicProfileDisplayName,
} from "../utils/academicProfileNames";
import { ACADEMIC_PROFILE_GUIDE_ROUTE } from "../utils/academicProfileGuide";
import { normalizeResumeBuilderState } from "../utils/resumeBuilder";
import { normalizeMaterialBookmarks } from "../utils/materialBookmarks";
import BACKGROUND_PRESETS, {
  CUSTOM_BACKGROUND_ACCENT_STORAGE_KEY,
  CUSTOM_BACKGROUND_DATA_STORAGE_KEY,
  CUSTOM_BACKGROUND_ID,
  CUSTOM_BACKGROUND_LAYOUT_STORAGE_KEY,
  CUSTOM_BACKGROUND_MAX_DATA_URL_LENGTH,
  CUSTOM_BACKGROUND_SURFACE_STORAGE_KEY,
  KIDS_BACKGROUND_PRESETS,
  createCustomBackgroundPreset,
  isKidsBackgroundGalleryEligible,
  isKidsBackgroundPresetId,
  isSafeCustomBackgroundDataUrl,
  readStoredCustomBackgroundPreset,
  resolveBackgroundPresetForProfile,
} from "../utils/backgroundPresets";
import {
  applyBackgroundPresentation,
  clearBackgroundPresentation,
  getBackgroundThumbnailPresentationVariables,
} from "../utils/backgroundPresentation";
import { detectCustomBackgroundLayout } from "../utils/customBackgroundFaceDetection";
import { runAppearanceStorageTransaction } from "../utils/appearanceStorage";
import { clearPrepMatrixAppCaches } from "../utils/appCache";
import {
  BACKGROUND_IMAGE_BLUR_MAX_PX,
  BACKGROUND_IMAGE_BLUR_STORAGE_KEY,
  normalizeBackgroundImageBlurPx,
  resolveBackgroundImageBlurPx,
  resolveEffectiveDarkMode,
} from "../utils/appearanceTheme";
import {
  disableStudyReminders,
  enableStudyReminders,
  getPushNotificationDiagnostic,
  getPushNotificationErrorMessage,
  getStudyReminderState,
  reconcileStudyReminders,
  sendTestStudyReminder,
} from "../utils/pushNotifications";
import {
  VOICE_PITCH_MAX,
  VOICE_PITCH_MIN,
  VOICE_RATE_MAX,
  VOICE_RATE_MIN,
  VOICE_VOLUME_MAX,
  VOICE_VOLUME_MIN,
  normalizeVoicePreferences,
} from "../utils/voicePreferences";
import {
  AUTO_LOCK_DEFAULT_MINUTES,
  AUTO_LOCK_MAX_MINUTES,
  AUTO_LOCK_MIN_MINUTES,
  normalizeAutoLockMinutes,
} from "../utils/autoLock";
import { toast } from "../utils/toast";
import "./SettingsPage.css";

const SETTINGS_SECTIONS = [
  { id: "profile", title: "Profile & Information" },
  { id: "system", title: "System" },
  { id: "appearance", title: "Appearance" },
  { id: "data-security", title: "Data & Security" },
];

const COLOR_PRESETS = [
  { name: "Teal (Default)", light: "7, 143, 120", dark: "36, 199, 177" },
  { name: "Blue", light: "29, 78, 216", dark: "59, 130, 246" },
  { name: "Greyish White", light: "100, 116, 139", dark: "226, 232, 240" },
  { name: "Indigo", light: "67, 56, 202", dark: "99, 102, 241" },
  { name: "Orange", light: "194, 65, 12", dark: "249, 115, 22" },
  { name: "Rose", light: "190, 24, 74", dark: "244, 63, 94" },
];
const CUSTOM_BACKGROUND_ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CUSTOM_BACKGROUND_MAX_FILE_BYTES = 12 * 1024 * 1024;
const CUSTOM_BACKGROUND_INITIAL_MAX_EDGE = 1920;
const CUSTOM_BACKGROUND_MAX_SOURCE_PIXELS = 40_000_000;
const ACADEMIC_CONFIRM_EXIT_MS = 180;
let backgroundThemeFallbackTimer = null;
let backgroundThemeTransitionLayer = null;

function loadCustomBackgroundImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, objectUrl });
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("We could not read that image. Try another JPG, PNG, or WebP file."));
    };
    image.src = objectUrl;
  });
}

function deriveCustomBackgroundColors(image) {
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = 40;
  sampleCanvas.height = 40;
  const sampleContext = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (!sampleContext) {
    return { accentRgb: "120, 160, 210", surfaceRgb: "12, 18, 32" };
  }

  sampleContext.drawImage(image, 0, 0, sampleCanvas.width, sampleCanvas.height);
  const pixels = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
  const totals = [0, 0, 0];
  let samples = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] < 96) continue;
    totals[0] += pixels[index];
    totals[1] += pixels[index + 1];
    totals[2] += pixels[index + 2];
    samples += 1;
  }
  if (!samples) {
    return { accentRgb: "120, 160, 210", surfaceRgb: "12, 18, 32" };
  }

  const average = totals.map((total) => total / samples);
  const accent = average.map((channel) => Math.min(235, Math.max(82, Math.round(channel * 0.72 + 72))));
  const surface = average.map((channel) => Math.min(58, Math.max(5, Math.round(channel * 0.2))));
  return {
    accentRgb: accent.join(", "),
    surfaceRgb: surface.join(", "),
  };
}

async function prepareCustomBackgroundImage(file) {
  if (!file || !CUSTOM_BACKGROUND_ALLOWED_TYPES.has(file.type)) {
    throw new Error("Choose a JPG, PNG, or WebP image for your background.");
  }
  if (file.size <= 0 || file.size > CUSTOM_BACKGROUND_MAX_FILE_BYTES) {
    throw new Error("Choose an image smaller than 12 MB.");
  }

  const { image, objectUrl } = await loadCustomBackgroundImage(file);
  try {
    if (
      !image.naturalWidth || !image.naturalHeight
      || image.naturalWidth * image.naturalHeight > CUSTOM_BACKGROUND_MAX_SOURCE_PIXELS
    ) {
      throw new Error("That image is too large to prepare safely. Try a smaller one.");
    }
    const layout = await detectCustomBackgroundLayout(image);
    const colors = deriveCustomBackgroundColors(image);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const maxEdge = Math.round(CUSTOM_BACKGROUND_INITIAL_MAX_EDGE * (0.8 ** attempt));
      const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not prepare that background image.");
      context.fillStyle = "#0b1020";
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/webp", Math.max(0.62, 0.84 - attempt * 0.05));
      if (
        dataUrl.length <= CUSTOM_BACKGROUND_MAX_DATA_URL_LENGTH
        && isSafeCustomBackgroundDataUrl(dataUrl)
      ) {
        return { file: dataUrl, ...colors, layout };
      }
    }
    throw new Error("That image is too detailed to save locally. Try a smaller image.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function runBackgroundThemeTransition(update) {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reduceMotion) {
    update();
    return;
  }

  backgroundThemeTransitionLayer?.remove();
  if (backgroundThemeFallbackTimer !== null) window.clearTimeout(backgroundThemeFallbackTimer);

  const rootStyles = window.getComputedStyle(document.documentElement);
  const bodyStyles = window.getComputedStyle(document.body);
  const transitionLayer = document.createElement("div");
  transitionLayer.className = "background-theme-transition-layer";
  transitionLayer.setAttribute("aria-hidden", "true");

  if (document.body.classList.contains("has-bg-image")) {
    const oldImage = rootStyles.getPropertyValue("--bg-image").trim();
    const oldPosition = rootStyles.getPropertyValue("--bg-image-position").trim() || "center";
    const oldForeground = rootStyles.getPropertyValue("--bg-image-foreground").trim();
    const oldForegroundSize = rootStyles.getPropertyValue("--bg-image-foreground-size").trim() || "cover";
    const oldForegroundPosition = rootStyles.getPropertyValue("--bg-image-foreground-position").trim() || "center";
    const oldOverlay = rootStyles.getPropertyValue("--bg-overlay-opacity").trim() || "0.55";
    const oldBrightness = rootStyles.getPropertyValue("--bg-brightness").trim() || "1";
    const oldBlur = rootStyles.getPropertyValue("--bg-image-blur").trim() || "0px";
    const oldInset = rootStyles.getPropertyValue("--bg-image-blur-inset").trim() || "0px";
    transitionLayer.classList.add("has-image");
    transitionLayer.style.inset = oldInset;
    if (oldForeground && oldForeground !== "none") {
      transitionLayer.style.backgroundImage = `linear-gradient(rgba(0, 0, 0, ${oldOverlay}), rgba(0, 0, 0, ${oldOverlay})), ${oldImage}, ${oldImage}`;
      transitionLayer.style.backgroundSize = `100% 100%, ${oldForegroundSize}, cover`;
      transitionLayer.style.backgroundPosition = `center, ${oldForegroundPosition}, ${oldPosition}`;
    } else {
      transitionLayer.style.backgroundImage = `linear-gradient(rgba(0, 0, 0, ${oldOverlay}), rgba(0, 0, 0, ${oldOverlay})), ${oldImage}`;
      transitionLayer.style.backgroundSize = "100% 100%, cover";
      transitionLayer.style.backgroundPosition = `center, ${oldPosition}`;
    }
    transitionLayer.style.filter = `brightness(${oldBrightness}) blur(${oldBlur})`;
  } else {
    transitionLayer.style.backgroundColor = bodyStyles.backgroundColor;
    transitionLayer.style.backgroundImage = bodyStyles.backgroundImage;
    transitionLayer.style.backgroundPosition = bodyStyles.backgroundPosition;
    transitionLayer.style.backgroundSize = bodyStyles.backgroundSize;
  }

  document.body.appendChild(transitionLayer);
  backgroundThemeTransitionLayer = transitionLayer;
  update();
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => transitionLayer.classList.add("is-fading"));
  });
  backgroundThemeFallbackTimer = window.setTimeout(() => {
    transitionLayer.remove();
    if (backgroundThemeTransitionLayer === transitionLayer) backgroundThemeTransitionLayer = null;
    backgroundThemeFallbackTimer = null;
  }, 1250);
}


function applyBackgroundImageBlurVariables(value, hasBackgroundImage) {
  const resolvedBlur = resolveBackgroundImageBlurPx(value, hasBackgroundImage);
  const blurInset = resolvedBlur > 0 ? -Math.ceil(resolvedBlur * 1.5) : 0;

  for (const target of [document.documentElement, document.body]) {
    target.style.setProperty("--bg-image-blur", `${resolvedBlur}px`);
    target.style.setProperty("--bg-image-blur-inset", `${blurInset}px`);
  }
}

const NOTIFICATION_INTENT_KEY = "prepmatrix_notifications_enabled";
const PUSH_DEVICE_ID_STORAGE_KEY = "prepmatrix_push_device_id";
const PUSH_SUBSCRIPTION_VERSION_STORAGE_KEY = "prepmatrix_push_subscription_version";
const NOTIFICATION_STATUS_RETRY_DELAYS_MS = [5000, 15000];
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;
const DEFINITIVE_NOTIFICATION_ERROR_CODES = new Set([
  "unsupported",
  "insecure-context",
  "permission-denied",
  "not-subscribed",
  "subscription-expired",
]);

function storeNotificationIntent(enabled) {
  try {
    localStorage.setItem(NOTIFICATION_INTENT_KEY, enabled ? "true" : "false");
  } catch {
    // Browser privacy settings may block local storage. The live browser
    // subscription remains the source of truth for the current page.
  }
}

function readNotificationIntent() {
  try {
    return localStorage.getItem(NOTIFICATION_INTENT_KEY) === "true";
  } catch {
    return false;
  }
}

function hasStoredNotificationBinding() {
  try {
    const deviceId = localStorage.getItem(PUSH_DEVICE_ID_STORAGE_KEY) || "";
    const subscriptionVersion = localStorage.getItem(PUSH_SUBSCRIPTION_VERSION_STORAGE_KEY) || "";
    return (
      UUID_V4_PATTERN.test(deviceId.trim()) &&
      SHA256_PATTERN.test(subscriptionVersion.trim())
    );
  } catch {
    return false;
  }
}

function getNotificationStateDisposition(state, preferred) {
  if (!state?.supported) return { clearIntent: true, enabled: false, status: "unsupported" };
  if (!state?.secure) return { clearIntent: true, enabled: false, status: "insecure" };
  if (state?.permission === "denied") {
    return { clearIntent: true, enabled: false, status: "blocked" };
  }
  if (preferred && state?.subscribed) {
    return { clearIntent: false, enabled: true, status: "connected" };
  }
  if (preferred) {
    return { clearIntent: true, enabled: false, status: "reconnect-needed" };
  }
  return { clearIntent: false, enabled: false, status: "off" };
}

function getNotificationErrorDisposition(error) {
  const diagnostic = getPushNotificationDiagnostic(error);
  if (diagnostic.code === "unsupported") {
    return { clearIntent: true, status: "unsupported" };
  }
  if (diagnostic.code === "insecure-context") {
    return { clearIntent: true, status: "insecure" };
  }
  if (diagnostic.code === "permission-denied") {
    return { clearIntent: true, status: "blocked" };
  }
  if (["not-subscribed", "subscription-expired"].includes(diagnostic.code)) {
    return { clearIntent: true, status: "reconnect-needed" };
  }
  if (["browser-cleanup-failed", "subscription-refresh", "subscription-state", "unsubscribe-state"].includes(diagnostic.code)) {
    return { clearIntent: false, status: "reconnect-needed" };
  }
  if (diagnostic.code === "server-config" && diagnostic.status !== 503) {
    return { clearIntent: true, status: "reconnect-needed" };
  }
  return {
    clearIntent: DEFINITIVE_NOTIFICATION_ERROR_CODES.has(diagnostic.code),
    status: "error",
  };
}

function ToggleSwitch({
  checked,
  onChange,
  label,
  subtitle,
  labelAccessory = null,
  trailingControl = null,
  disabled = false,
}) {
  return (
    <div className="toggle-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="toggle-row-title">
          <strong style={{ fontSize: '0.95rem' }}>{label}</strong>
          {labelAccessory}
        </div>
        {subtitle && <p className="card-subtext" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>{subtitle}</p>}
      </div>
      <div className="toggle-row-actions">
        {trailingControl}
        <SquishSwitch
          ariaLabel={label}
          checked={checked}
          className="settings-squish-switch"
          disabled={disabled}
          height={22}
          hoverScale={1.045}
          onChange={onChange}
          radius={11}
          speed={55}
          stretch={70}
          width={40}
        />
      </div>
    </div>
  );
}

function SettingsWakeControl({
  label,
  displayValue,
  startLabel,
  endLabel,
  className = "",
  ...sliderProps
}) {
  return (
    <div className={`settings-wake-control${className ? ` ${className}` : ""}`}>
      <div className="settings-wake-control__heading">
        <strong>{label}</strong>
        <output>{displayValue}</output>
      </div>
      <WakeSlider
        ariaLabel={label}
        bars={24}
        crestColor="var(--settings-wake-crest)"
        fillColor="var(--settings-wake-fill)"
        gap={3}
        height={42}
        restHeight={9}
        trackColor="var(--settings-wake-track)"
        {...sliderProps}
      />
      {startLabel || endLabel ? (
        <div aria-hidden="true" className="settings-wake-control__ends">
          <span>{startLabel}</span>
          <span>{endLabel}</span>
        </div>
      ) : null}
    </div>
  );
}

function SettingsSloshControl({
  label,
  displayValue,
  disabled = false,
  formatValue,
  min,
  max,
  step,
  value,
  onChange,
}) {
  const range = max - min;
  const level = range > 0 ? Math.max(0, Math.min(100, ((value - min) / range) * 100)) : 0;
  const levelToValue = (nextLevel) => {
    const nextValue = min + (range * nextLevel) / 100;
    const snapped = step > 0 ? min + Math.round((nextValue - min) / step) * step : nextValue;
    return Number(Math.max(min, Math.min(max, snapped)).toFixed(4));
  };
  const handleChange = (nextLevel) => {
    if (disabled || range <= 0) return;
    onChange(levelToValue(nextLevel));
  };

  return (
    <div className="settings-slosh-control">
      <div className="settings-wake-control__heading">
        <strong>{label}</strong>
        <output>{displayValue}</output>
      </div>
      <SloshGauge
        ariaLabel={label}
        ariaValueText={(nextLevel) => formatValue?.(levelToValue(nextLevel)) || displayValue}
        className="settings-appearance-gauge"
        disabled={disabled}
        glassColor="var(--settings-slosh-glass)"
        height={28}
        interactive
        liquidColor="var(--settings-slosh-liquid)"
        onChange={handleChange}
        radius={14}
        showValue={false}
        step={range > 0 ? (step / range) * 100 : 1}
        ticks={0}
        value={level}
        width="100%"
      />
    </div>
  );
}

function SettingsPage({
  userProfile, setUserProfile, setAcademicLevel, setAcademicTrack,
  darkMode, setDarkMode, subjects, schedule, completed, materialBookmarks,
  goalReminderData, goalReminderSettings, resumeBuilder, memoryReviewData, plannerHistory = [],
  academicLevel, academicTrack, setSubjects, setSchedule, setCompleted,
  setMaterialBookmarks, setGoalReminderData, setGoalReminderSettings, setResumeBuilder,
  setNotification, onAccountDeleted,
  onPreferencesChange,
  onAcademicProfileChange,
  academicProfileDataId = "",
  profileContext = null,
  onCreateAcademicProfile,
  onImportActiveProfileWorkspace,
  workspaceTransitioning = false,
  activeVoiceName, onPreviewVoice, setVoicePreferences, voicePreferences,
  cursorStyle: parentCursorStyle, setCursorStyle: setParentCursorStyle,
  autoHideTopBar, onAutoHideTopBarChange,
  autoLockEnabled = false,
  autoLockMinutes = AUTO_LOCK_DEFAULT_MINUTES,
  onAutoLockEnabledChange,
  onAutoLockMinutesChange,
  onBackgroundThemeChange,
  youngKidsMode = false,
  kidsParentAccess = null,
  onKidsParentAccessChange,
  onKidsParentLocked,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const profileCardHighlightRequested = location.state?.highlightProfileInstitution === true;
  const settingsQuery = new URLSearchParams(location.search);
  const requestedSettingsSection = settingsQuery.get("section");
  const aiIntent = settingsQuery.get("ai");
  const selectedSettingsSection = SETTINGS_SECTIONS.find(({ id }) => id === requestedSettingsSection);
  const settingsSection = profileCardHighlightRequested ? "profile" : selectedSettingsSection?.id || "home";
  const settingsPageFixed = ["home", "profile", "system", "appearance"].includes(settingsSection);
  const settingsTitle = SETTINGS_SECTIONS.find(({ id }) => id === settingsSection)?.title || "Settings";
  const settingsTitleRef = useRef(null);
  const settingsContentRef = useRef(null);
  const previousSettingsSectionRef = useRef(settingsSection);

  useEffect(() => {
    const sectionChanged = previousSettingsSectionRef.current !== settingsSection;
    if (!sectionChanged && !settingsPageFixed) return;
    previousSettingsSectionRef.current = settingsSection;
    window.scrollTo({ top: 0, behavior: "instant" });
    settingsContentRef.current?.scrollTo({ top: 0, behavior: "instant" });
    if (sectionChanged) settingsTitleRef.current?.focus({ preventScroll: true });
  }, [settingsSection, settingsPageFixed]);

  const { isKnown: creditsKnown, isPersonal, loading: creditsLoading, quota: creditsQuota } = useAiQuota();
  const creditsRemaining = creditsKnown ? Math.max(0, creditsQuota.remaining) : 0;
  const creditsLimit = creditsKnown ? Math.max(1, creditsQuota.limit || 100) : 100;
  const creditsProcessing = creditsKnown ? Math.max(0, creditsQuota.reserved || 0) : 0;
  const creditsUsed = creditsKnown
    ? Math.max(0, creditsQuota.used ?? creditsLimit - creditsRemaining - creditsProcessing)
    : 0;
  const creditsLow = !isPersonal && creditsKnown && creditsRemaining < 15;
  const assistantVoicePreferences = normalizeVoicePreferences(voicePreferences);
  const updateVoicePreference = (key, value) => {
    setVoicePreferences?.((currentPreferences) => {
      const nextPreferences = normalizeVoicePreferences({
        ...currentPreferences,
        [key]: value,
      });
      onPreferencesChange?.({ voicePreferences: nextPreferences });
      return nextPreferences;
    });
  };
  const handleVoicePreview = (preferenceOverrides) => {
    if (!onPreviewVoice?.(preferenceOverrides)) {
      toast.error("Voice preview is not supported in this browser.");
    }
  };
  const initialAcademicProfile = normalizeAcademicProfile({
    ...userProfile,
    academicLevel: academicLevel || userProfile?.academicLevel,
    academicTrack: academicTrack || userProfile?.academicTrack,
  });
  const {
    activeProfile: activeAcademicProfileSlot,
    hasTwoProfiles,
    availableProfileLabel,
  } = getAcademicProfileSlots(userProfile);
  const kidsBackgroundsEligible = isKidsBackgroundGalleryEligible(
    initialAcademicProfile,
    youngKidsMode,
  );
  // Account settings state
  const [username, setUsername] = useState(userProfile?.username || "");
  const [age, setAge] = useState(userProfile?.age || "");
  useEffect(() => { setUsername(userProfile?.username || ""); }, [userProfile?.username]);
  useEffect(() => { setAge(userProfile?.age || ""); }, [userProfile?.age]);
  const [institutionName, setInstitutionName] = useState(userProfile?.institutionName || "");
  const [academicDrafts, setAcademicDrafts] = useState(() => createSettingsAcademicDrafts(
    initialAcademicProfile,
  ));
  const activeAcademicDraft = getActiveSettingsAcademicDraft(academicDrafts);
  const educationStage = academicDrafts.activeStage;
  const profileTrack = activeAcademicDraft.academicTrack;
  const department = activeAcademicDraft.department;
  const grade = activeAcademicDraft.grade;
  const schoolStream = activeAcademicDraft.schoolStream;
  const degree = activeAcademicDraft.degree;
  const [profileImage, setProfileImage] = useState(userProfile?.profileImage || "");
  const activeProfileDisplayName = getAcademicProfileDisplayName(activeAcademicProfileSlot);
  const [profileNameDraft, setProfileNameDraft] = useState(activeProfileDisplayName);
  const [editingProfileName, setEditingProfileName] = useState(false);
  const [savingProfileName, setSavingProfileName] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [pendingAcademicAction, setPendingAcademicAction] = useState(null);
  const [academicActionDialogOpen, setAcademicActionDialogOpen] = useState(false);
  const profileImageInputRef = useRef(null);
  const profileCardRef = useRef(null);
  const profileNameInputRef = useRef(null);
  const profileSaveButtonRef = useRef(null);
  const profileMutationInFlightRef = useRef(false);
  const academicActionDismissTimerRef = useRef(null);
  const profileCardHighlightTimerRef = useRef(null);
  const [profileCardHighlighted, setProfileCardHighlighted] = useState(false);
  const academicProfileEditable = !youngKidsMode || Boolean(kidsParentAccess?.unlocked);
  const academicFieldsEditable = academicProfileEditable && !hasTwoProfiles;
  const profileMutationBusy = savingProfile || savingProfileName || workspaceTransitioning;

  useEffect(() => () => {
    if (profileCardHighlightTimerRef.current) {
      clearTimeout(profileCardHighlightTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!profileCardHighlightRequested) return;

    profileCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    setProfileCardHighlighted(true);
    if (profileCardHighlightTimerRef.current) {
      clearTimeout(profileCardHighlightTimerRef.current);
    }
    profileCardHighlightTimerRef.current = window.setTimeout(() => {
      setProfileCardHighlighted(false);
      profileCardHighlightTimerRef.current = null;
    }, 2000);
    const search = new URLSearchParams(location.search);
    search.set("section", "profile");
    navigate(`${location.pathname}?${search}${location.hash}`, {
      replace: true,
      state: null,
    });
  }, [
    location.hash,
    location.pathname,
    location.search,
    navigate,
    profileCardHighlightRequested,
  ]);

  useEffect(() => () => {
    if (academicActionDismissTimerRef.current) {
      clearTimeout(academicActionDismissTimerRef.current);
    }
  }, []);

  const updateAcademicDraft = (patch) => {
    setAcademicDrafts((current) => updateSettingsAcademicDraft(current, patch));
  };

  const handleEducationStageChange = (nextStage) => {
    setAcademicDrafts((current) => switchSettingsAcademicStage(current, nextStage));
  };

  useEffect(() => {
    const normalizedProfile = normalizeAcademicProfile({
      academicLevel: academicLevel || userProfile?.academicLevel,
      academicTrack: academicTrack || userProfile?.academicTrack,
      department: userProfile?.department,
      degree: userProfile?.degree,
      grade: userProfile?.grade,
      schoolStream: userProfile?.schoolStream,
      schoolType: userProfile?.schoolType,
    });
    setAcademicDrafts((current) => hydrateSettingsAcademicDrafts(
      current,
      normalizedProfile,
    ));
  }, [
    academicLevel,
    academicTrack,
    userProfile?.academicLevel,
    userProfile?.academicTrack,
    userProfile?.department,
    userProfile?.degree,
    userProfile?.grade,
    userProfile?.schoolStream,
    userProfile?.schoolType,
    userProfile?.activeAcademicProfileId,
  ]);

  useEffect(() => {
    setInstitutionName(userProfile?.institutionName || "");
  }, [userProfile?.institutionName]);

  // Security state
  const [email, setEmail] = useState(userProfile?.email || "");
  useEffect(() => {
    setProfileNameDraft(activeProfileDisplayName);
    setEditingProfileName(false);
  }, [activeAcademicProfileSlot?.dataId, activeProfileDisplayName]);

  useEffect(() => {
    if (!editingProfileName) return;
    const frame = window.requestAnimationFrame(() => {
      profileNameInputRef.current?.focus();
      profileNameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingProfileName]);

  const [currentPassword, setCurrentPassword] = useState("");
  const [isCurrentPasswordCorrect, setIsCurrentPasswordCorrect] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [isOtpLimitReached, setIsOtpLimitReached] = useState(false);

  useEffect(() => {
    if (!currentPassword) {
      setIsCurrentPasswordCorrect(false);
      return undefined;
    }

    const delayDebounce = setTimeout(async () => {
      try {
        const data = await api.post("/api/auth/check-password", { password: currentPassword });
        setIsCurrentPasswordCorrect(!!data.correct);
      } catch {
        setIsCurrentPasswordCorrect(false);
      }
    }, 250);

    return () => clearTimeout(delayDebounce);
  }, [currentPassword]);

  useEffect(() => {
    if (otpCountdown <= 0 || isOtpVerified) return;
    const interval = setInterval(() => {
      setOtpCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [otpCountdown, isOtpVerified]);

  // System Preferences state
  const [autoLockMinutesDraft, setAutoLockMinutesDraft] = useState(() => String(
    normalizeAutoLockMinutes(autoLockMinutes, AUTO_LOCK_DEFAULT_MINUTES),
  ));
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const stored = localStorage.getItem("prepmatrix_sound_enabled");
    return stored === null ? true : stored === "true";
  });
  const [notificationsEnabled, setNotificationsEnabled] = useState(readNotificationIntent);
  const [notificationsBusy, setNotificationsBusy] = useState(true);
  const [notificationStatus, setNotificationStatus] = useState("checking");
  const [notificationIntent, setNotificationIntent] = useState(readNotificationIntent);
  const [notificationTestBusy, setNotificationTestBusy] = useState(false);

  useEffect(() => {
    setAutoLockMinutesDraft(String(
      normalizeAutoLockMinutes(autoLockMinutes, AUTO_LOCK_DEFAULT_MINUTES),
    ));
  }, [autoLockMinutes]);

  const commitAutoLockMinutes = () => {
    const normalized = normalizeAutoLockMinutes(
      autoLockMinutesDraft,
      normalizeAutoLockMinutes(autoLockMinutes, AUTO_LOCK_DEFAULT_MINUTES),
    );
    setAutoLockMinutesDraft(String(normalized));
    onAutoLockMinutesChange?.(normalized);
  };

  const handleAutoLockMinutesKeyDown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commitAutoLockMinutes();
  };

  useEffect(() => {
    let isActive = true;
    let inspectionInFlight = false;
    let retryIndex = 0;
    let retryTimeoutId = null;

    const scheduleInspectionRetry = () => {
      if (!isActive || retryIndex >= NOTIFICATION_STATUS_RETRY_DELAYS_MS.length) return;
      const delay = NOTIFICATION_STATUS_RETRY_DELAYS_MS[retryIndex];
      retryIndex += 1;
      retryTimeoutId = window.setTimeout(inspectNotifications, delay);
    };

    const inspectNotifications = async () => {
      if (inspectionInFlight) return;
      inspectionInFlight = true;
      const preferred = readNotificationIntent();
      if (isActive) {
        setNotificationsBusy(true);
        setNotificationStatus("checking");
        setNotificationIntent(preferred);
      }

      try {
        let state = preferred
          ? await reconcileStudyReminders({}, { repairMissing: true })
          : await getStudyReminderState();
        if (!preferred && isActive && (state.subscribed || hasStoredNotificationBinding())) {
          await disableStudyReminders();
          state = await getStudyReminderState();
        }
        if (!isActive) return;
        const disposition = getNotificationStateDisposition(state, preferred);
        if (disposition.clearIntent) {
          storeNotificationIntent(false);
          setNotificationIntent(false);
        }
        if (!disposition.clearIntent) retryIndex = 0;
        setNotificationsEnabled(disposition.enabled);
        setNotificationStatus(disposition.status);
      } catch (error) {
        if (!isActive) return;
        const disposition = getNotificationErrorDisposition(error);
        if (disposition.clearIntent) {
          storeNotificationIntent(false);
          setNotificationIntent(false);
        }
        const shouldKeepEnabled = (
          !disposition.clearIntent && disposition.status === "error" && preferred
        );
        if (shouldKeepEnabled) scheduleInspectionRetry();
        setNotificationsEnabled(shouldKeepEnabled);
        setNotificationStatus(disposition.status);
        console.warn("Push notification status check failed:", getPushNotificationDiagnostic(error));
      } finally {
        if (isActive) setNotificationsBusy(false);
        inspectionInFlight = false;
      }
    };

    const inspectWhenOnline = () => {
      if (retryTimeoutId !== null) window.clearTimeout(retryTimeoutId);
      retryTimeoutId = null;
      retryIndex = 0;
      inspectNotifications();
    };
    inspectNotifications();
    window.addEventListener("online", inspectWhenOnline);
    return () => {
      isActive = false;
      if (retryTimeoutId !== null) window.clearTimeout(retryTimeoutId);
      window.removeEventListener("online", inspectWhenOnline);
    };
  }, []);

  const notificationSubtitle = notificationsBusy
    ? "Checking the browser notification connection..."
    : notificationStatus === "connected"
      ? ""
      : notificationStatus === "blocked"
        ? "Notifications are blocked by the browser or operating system. Allow them in site settings first."
        : notificationStatus === "unsupported"
          ? "Push notifications are not supported by this browser."
          : notificationStatus === "insecure"
            ? "Push notifications require a secure HTTPS connection."
            : notificationStatus === "reconnect-needed"
              ? "This browser is no longer connected. Turn action alerts on to reconnect it."
              : notificationStatus === "error"
                ? notificationIntent
                  ? "The connection could not be verified. Your alert preference is saved and the app will retry."
                  : "Notification cleanup could not be confirmed. Try the switch again when you are online."
              : "Action alerts are off on this browser. Turn them on to receive important study alerts.";
  const notificationToggleDisabled = notificationsBusy || ["unsupported", "insecure"].includes(notificationStatus);
  const notificationToggleChecked = notificationsBusy ? notificationIntent : notificationsEnabled;

  const [wakeMode, setWakeMode] = useState(() =>
    localStorage.getItem("prepmatrix_wake_mode") === "true"
  );

  const toggleWakeMode = (nextValue) => {
    const next = typeof nextValue === "boolean" ? nextValue : !wakeMode;
    setWakeMode(next);
    localStorage.setItem("prepmatrix_wake_mode", next ? "true" : "false");
    onPreferencesChange?.({ wakeMode: next });
    if (next) {
      window.studyVoiceAssistant?.startWakeListening?.();
    } else {
      window.studyVoiceAssistant?.stopWakeListening?.();
    }
    toast.success(next ? "Wake mode enabled. Say Hey Prep, Prep Matrix, or Hey PrepMatrix." : "Wake mode disabled.");
  };

  const toggleNotifications = async (nextValue) => {
    if (notificationToggleDisabled) return;
    const nextVal = typeof nextValue === "boolean" ? nextValue : !notificationToggleChecked;
    setNotificationsBusy(true);
    setNotificationStatus("checking");

    if (nextVal) {
      storeNotificationIntent(true);
      setNotificationIntent(true);
      try {
        await enableStudyReminders();
        setNotificationsEnabled(true);
        setNotificationStatus("connected");
        toast.success("Action alerts enabled!");
      } catch (error) {
        const disposition = getNotificationErrorDisposition(error);
        console.warn("Push notification setup failed:", getPushNotificationDiagnostic(error));
        if (disposition.clearIntent) {
          storeNotificationIntent(false);
          setNotificationIntent(false);
        }
        setNotificationsEnabled(
          !disposition.clearIntent && disposition.status === "error"
        );
        setNotificationStatus(disposition.status);
        toast.error(getPushNotificationErrorMessage(error));
      } finally {
        setNotificationsBusy(false);
      }
      return;
    }

    try {
      await disableStudyReminders();
      storeNotificationIntent(false);
      setNotificationIntent(false);
      setNotificationsEnabled(false);
      setNotificationStatus("off");
      toast.success("Action alerts disabled.");
    } catch (error) {
      const diagnostic = getPushNotificationDiagnostic(error);
      console.warn("Push notification cleanup warning:", diagnostic);

      if (diagnostic.code === "browser-cleanup-failed") {
        storeNotificationIntent(false);
        setNotificationIntent(false);
        setNotificationsEnabled(false);
        setNotificationStatus("reconnect-needed");
      } else {
        storeNotificationIntent(true);
        setNotificationIntent(true);
        setNotificationsEnabled(true);
        setNotificationStatus("error");
      }
      toast.warn(getPushNotificationErrorMessage(error));
    } finally {
      setNotificationsBusy(false);
    }
  };

  const sendTestNotification = async () => {
    if (
      notificationTestBusy ||
      notificationsBusy ||
      !notificationsEnabled ||
      notificationStatus !== "connected"
    ) return;
    setNotificationTestBusy(true);
    try {
      await sendTestStudyReminder();
      setNotificationStatus("connected");
      toast.success("Test notification sent. It should appear shortly.");
    } catch (error) {
      const diagnostic = getPushNotificationDiagnostic(error);
      const disposition = getNotificationErrorDisposition(error);
      console.warn("Push notification test failed:", diagnostic);
      if (disposition.clearIntent) {
        storeNotificationIntent(false);
        setNotificationIntent(false);
        setNotificationsEnabled(false);
        setNotificationStatus(disposition.status);
      } else if (diagnostic.status !== 429) {
        setNotificationStatus("error");
      }
      toast.error(getPushNotificationErrorMessage(error));
    } finally {
      setNotificationTestBusy(false);
    }
  };
  // Data Management state
  const [confirmReset, setConfirmReset] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [clearingWorkspaceData, setClearingWorkspaceData] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [showPasswordStep, setShowPasswordStep] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletePasswordError, setDeletePasswordError] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Appearance state
  const [fontSize, setFontSize] = useState(
    localStorage.getItem("prepmatrix_font_size") || "medium"
  );
  const [cardSize, setCardSize] = useState(
    localStorage.getItem("prepmatrix_card_size") || "cozy"
  );

  // Background presets and custom state
  const [bgLight] = useState(
    localStorage.getItem("prepmatrix_bg_light") || "#e2e8f0"
  );
  const [bgDark] = useState(
    localStorage.getItem("prepmatrix_bg_dark") || "#070b15"
  );

  // Glassy toggles state
  const [glassyCards, setGlassyCards] = useState(() => {
    const stored = localStorage.getItem("prepmatrix_glassy_panels");
    return stored === null ? true : stored === "true";
  });
  const [glassyButtons] = useState(() => {
    const stored = localStorage.getItem("prepmatrix_glassy_buttons");
    return stored === null ? true : stored === "true";
  });

  // Font family and weight style configurations
  const [fontFamilyStyle, setFontFamilyStyle] = useState(
    localStorage.getItem("prepmatrix_font_style") || "sans"
  );
  const [fontWeightStyle, setFontWeightStyle] = useState(
    localStorage.getItem("prepmatrix_font_weight") || "regular"
  );
  const [bgImageId, setBgImageId] = useState(
    localStorage.getItem("prepmatrix_bg_image_id") || ""
  );
  const [bgOverlayOpacity, setBgOverlayOpacity] = useState(
    parseFloat(localStorage.getItem("prepmatrix_bg_overlay_opacity") || "0.55")
  );
  const [glassOpacity, setGlassOpacity] = useState(
    parseFloat(localStorage.getItem("prepmatrix_glass_opacity") || "0.6")
  );
  const [backgroundImageBlur, setBackgroundImageBlur] = useState(() =>
    normalizeBackgroundImageBlurPx(localStorage.getItem(BACKGROUND_IMAGE_BLUR_STORAGE_KEY))
  );
  const [showKidsBackgrounds, setShowKidsBackgrounds] = useState(() => (
    kidsBackgroundsEligible
    && KIDS_BACKGROUND_PRESETS.some(({ id }) => id === localStorage.getItem("prepmatrix_bg_image_id"))
  ));
  const [customBackgroundPreset, setCustomBackgroundPreset] = useState(() => (
    readStoredCustomBackgroundPreset() || null
  ));
  const [customBackgroundStatus, setCustomBackgroundStatus] = useState("");
  const [customBackgroundBusy, setCustomBackgroundBusy] = useState(false);
  const customBackgroundInputRef = useRef(null);
  const customBackgroundRequestRef = useRef(0);
  const customBackgroundMountedRef = useRef(true);
  const selectedBackgroundPreset = resolveBackgroundPresetForProfile(
    bgImageId,
    {
      customPreset: customBackgroundPreset || undefined,
      kidsBackgroundsEligible,
    },
  );
  const hasSelectedBackgroundImage = Boolean(selectedBackgroundPreset);
  const kidsGalleryActive = kidsBackgroundsEligible && showKidsBackgrounds;
  const displayedBackgroundPresets = kidsGalleryActive
    ? KIDS_BACKGROUND_PRESETS
    : BACKGROUND_PRESETS;

  // Color Palette state
  const [accentRgbLight, setAccentRgbLight] = useState(
    localStorage.getItem("prepmatrix_accent_rgb_light") || "7, 143, 120"
  );
  const [accentRgbDark, setAccentRgbDark] = useState(
    localStorage.getItem("prepmatrix_accent_rgb_dark") || "36, 199, 177"
  );
  const [transparency] = useState(
    parseFloat(localStorage.getItem("prepmatrix_accent_opacity") || "0.16")
  );
  const [contrast] = useState(
    parseFloat(localStorage.getItem("prepmatrix_border_opacity") || "0.3")
  );

  const savedRef = useRef(false);
  const deleteConfirmRef = useRef(null);
  const clearDataButtonRef = useRef(null);

  useEffect(() => {
    customBackgroundMountedRef.current = true;
    return () => {
      customBackgroundMountedRef.current = false;
      customBackgroundRequestRef.current += 1;
      if (backgroundThemeFallbackTimer !== null) {
        window.clearTimeout(backgroundThemeFallbackTimer);
        backgroundThemeFallbackTimer = null;
      }
      backgroundThemeTransitionLayer?.remove();
      backgroundThemeTransitionLayer = null;
    };
  }, []);

  // Dynamic Typography Helpers
  const applyFontFamilyVars = (style) => {
    let base = '"Manrope", sans-serif';
    let display = '"Space Grotesk", sans-serif';

    if (style === "clean") {
      base = '"Inter", sans-serif';
      display = '"Outfit", sans-serif';
    } else if (style === "rounded") {
      base = '"Nunito", sans-serif';
      display = '"Quicksand", sans-serif';
    } else if (style === "geometric") {
      base = '"Poppins", sans-serif';
      display = '"Raleway", sans-serif';
    } else if (style === "humanist") {
      base = '"Source Sans 3", sans-serif';
      display = '"DM Sans", sans-serif';
    } else if (style === "editorial") {
      base = '"Plus Jakarta Sans", sans-serif';
      display = '"Raleway", sans-serif';
    } else if (style === "serif") {
      base = '"Lora", serif';
      display = '"Playfair Display", serif';
    } else if (style === "classic") {
      base = '"Merriweather", serif';
      display = '"Crimson Text", serif';
    } else if (style === "mono") {
      base = '"Fira Code", monospace';
      display = '"Space Mono", monospace';
    }

    document.documentElement.style.setProperty("--font-family-base", base);
    document.body.style.setProperty("--font-family-base", base);
    document.documentElement.style.setProperty("--font-family-display", display);
    document.body.style.setProperty("--font-family-display", display);
  };

  const applyFontWeightVars = (weight) => {
    let normal = "400";
    let medium = "500";
    let bold = "600";
    let title = "700";

    if (weight === "light") {
      normal = "300";
      medium = "400";
      bold = "500";
      title = "600";
    } else if (weight === "medium") {
      normal = "500";
      medium = "600";
      bold = "700";
      title = "800";
    } else if (weight === "bold") {
      normal = "600";
      medium = "700";
      bold = "800";
      title = "900";
    }

    document.documentElement.style.setProperty("--font-weight-normal", normal);
    document.body.style.setProperty("--font-weight-normal", normal);

    document.documentElement.style.setProperty("--font-weight-medium", medium);
    document.body.style.setProperty("--font-weight-medium", medium);

    document.documentElement.style.setProperty("--font-weight-bold", bold);
    document.body.style.setProperty("--font-weight-bold", bold);

    document.documentElement.style.setProperty("--font-weight-title", title);
    document.body.style.setProperty("--font-weight-title", title);
  };

  // Store initial settings for reverting if unsaved
  const initialSettings = useRef({
    darkMode: darkMode,
    fontSize: localStorage.getItem("prepmatrix_font_size") || "medium",
    cardSize: localStorage.getItem("prepmatrix_card_size") || "cozy",
    accentRgbLight: localStorage.getItem("prepmatrix_accent_rgb_light") || "7, 143, 120",
    accentRgbDark: localStorage.getItem("prepmatrix_accent_rgb_dark") || "36, 199, 177",
    transparency: localStorage.getItem("prepmatrix_accent_opacity") || "0.16",
    contrast: localStorage.getItem("prepmatrix_border_opacity") || "0.3",
    bgLight: localStorage.getItem("prepmatrix_bg_light") || "#f8fafc",
    bgDark: localStorage.getItem("prepmatrix_bg_dark") || "#070b15",
    glassyCards: localStorage.getItem("prepmatrix_glassy_panels") !== "false",
    glassyButtons: localStorage.getItem("prepmatrix_glassy_buttons") !== "false",
    fontStyle: localStorage.getItem("prepmatrix_font_style") || "sans",
    fontWeight: localStorage.getItem("prepmatrix_font_weight") || "regular",
    bgImageId: localStorage.getItem("prepmatrix_bg_image_id") || "",
    bgOverlayOpacity: parseFloat(localStorage.getItem("prepmatrix_bg_overlay_opacity") || "0.55"),
    glassOpacity: parseFloat(localStorage.getItem("prepmatrix_glass_opacity") || "0.6"),
    backgroundImageBlur: normalizeBackgroundImageBlurPx(localStorage.getItem(BACKGROUND_IMAGE_BLUR_STORAGE_KEY)),
    kidsBackgroundsEligible,
  });

  // 1. Real-time preview of style options on change
  useEffect(() => {
    savedRef.current = false;
    const imgPreset = resolveBackgroundPresetForProfile(bgImageId, {
      customPreset: customBackgroundPreset || undefined,
      kidsBackgroundsEligible,
    });
    const isDark = resolveEffectiveDarkMode(darkMode, Boolean(imgPreset));
    document.body.classList.toggle("dark", isDark);
    document.documentElement.classList.toggle("dark", isDark);

    const activeRgb = isDark ? accentRgbDark : accentRgbLight;
    document.documentElement.style.setProperty("--accent-rgb", activeRgb);
    document.body.style.setProperty("--accent-rgb", activeRgb);

    document.documentElement.style.setProperty("--accent", `rgb(${activeRgb})`);
    document.body.style.setProperty("--accent", `rgb(${activeRgb})`);

    document.documentElement.style.setProperty("--accent-opacity", transparency.toString());
    document.body.style.setProperty("--accent-opacity", transparency.toString());

    document.documentElement.style.setProperty("--border-opacity", contrast.toString());
    document.body.style.setProperty("--border-opacity", contrast.toString());

    document.documentElement.style.setProperty(
      "--base-font-size",
      fontSize === "small" ? "14px" : fontSize === "large" ? "18px" : "16px"
    );
    document.body.style.setProperty(
      "--base-font-size",
      fontSize === "small" ? "14px" : fontSize === "large" ? "18px" : "16px"
    );

    document.documentElement.style.setProperty(
      "--card-padding",
      cardSize === "compact" ? "18px" : cardSize === "spacious" ? "40px" : "30px"
    );
    document.body.style.setProperty(
      "--card-padding",
      cardSize === "compact" ? "18px" : cardSize === "spacious" ? "40px" : "30px"
    );

    document.documentElement.style.setProperty(
      "--radius-lg",
      cardSize === "compact" ? "16px" : cardSize === "spacious" ? "32px" : "24px"
    );
    document.body.style.setProperty(
      "--radius-lg",
      cardSize === "compact" ? "16px" : cardSize === "spacious" ? "32px" : "24px"
    );

    // Apply Background colors
    const activeBg = isDark ? bgDark : bgLight;
    document.documentElement.style.setProperty("--bg", activeBg);
    document.body.style.setProperty("--bg", activeBg);

    document.documentElement.style.setProperty("--bg-secondary", activeBg);
    document.body.style.setProperty("--bg-secondary", activeBg);

    // Apply Glassy toggles
    document.body.classList.toggle("no-glass-cards", !glassyCards);
    document.body.classList.toggle("no-glass-buttons", !glassyButtons);

    // Apply custom typography options
    applyFontFamilyVars(fontFamilyStyle);
    applyFontWeightVars(fontWeightStyle);

    // Background image live-preview
    if (imgPreset) {
      document.body.classList.add("has-bg-image");
      document.documentElement.style.setProperty("--bg-image", `url(${imgPreset.file})`);
      applyBackgroundPresentation([document.documentElement, document.body], imgPreset);
      document.documentElement.style.setProperty("--bg-surface-rgb", imgPreset.surfaceRgb);
      const mappedOverlay = (bgOverlayOpacity * 0.5).toString();
      document.documentElement.style.setProperty("--bg-overlay-opacity", mappedOverlay);
      document.body.style.setProperty("--bg-overlay-opacity", mappedOverlay);
      const bgBrightness = Math.pow(Math.max(0, 1 - bgOverlayOpacity * 0.5), 4.5);
      document.documentElement.style.setProperty("--bg-brightness", bgBrightness.toString());
      document.body.style.setProperty("--bg-brightness", bgBrightness.toString());
      document.documentElement.style.setProperty("--accent-rgb", imgPreset.accentRgb);
      document.body.style.setProperty("--accent-rgb", imgPreset.accentRgb);
      document.documentElement.style.setProperty("--accent", `rgb(${imgPreset.accentRgb})`);
      document.body.style.setProperty("--accent", `rgb(${imgPreset.accentRgb})`);
    } else {
      document.body.classList.remove("has-bg-image");
      document.documentElement.style.removeProperty("--bg-image");
      clearBackgroundPresentation([document.documentElement, document.body]);
      document.documentElement.style.removeProperty("--bg-surface-rgb");
      document.documentElement.style.removeProperty("--bg-overlay-opacity");
      document.body.style.removeProperty("--bg-overlay-opacity");
      document.documentElement.style.removeProperty("--bg-brightness");
      document.body.style.removeProperty("--bg-brightness");
    }

    document.documentElement.style.setProperty("--glass-opacity", glassOpacity.toString());
    document.body.style.setProperty("--glass-opacity", glassOpacity.toString());
    applyBackgroundImageBlurVariables(backgroundImageBlur, Boolean(imgPreset));

  }, [
    darkMode, accentRgbLight, accentRgbDark, transparency, contrast, fontSize, cardSize,
    bgLight, bgDark, glassyCards, glassyButtons, fontFamilyStyle, fontWeightStyle, bgImageId,
    bgOverlayOpacity, glassOpacity, backgroundImageBlur, customBackgroundPreset, kidsBackgroundsEligible
  ]);

  // 2. Revert styles on unmount if changes were not saved
  useEffect(() => {
    return () => {
      if (!savedRef.current) {
        const init = initialSettings.current;
        const imgPreset = resolveBackgroundPresetForProfile(init.bgImageId, {
          kidsBackgroundsEligible: init.kidsBackgroundsEligible,
        });
        onBackgroundThemeChange?.(init.bgImageId, Boolean(imgPreset));
        const restoredDarkMode = setDarkMode(init.darkMode, { preservePreference: true });
        const isDark = resolveEffectiveDarkMode(
          typeof restoredDarkMode === "boolean" ? restoredDarkMode : init.darkMode,
          Boolean(imgPreset),
        );
        document.body.classList.toggle("dark", isDark);
        document.documentElement.classList.toggle("dark", isDark);

        document.documentElement.style.setProperty(
          "--base-font-size",
          init.fontSize === "small" ? "14px" : init.fontSize === "large" ? "18px" : "16px"
        );
        document.body.style.setProperty(
          "--base-font-size",
          init.fontSize === "small" ? "14px" : init.fontSize === "large" ? "18px" : "16px"
        );

        document.documentElement.style.setProperty(
          "--card-padding",
          init.cardSize === "compact" ? "18px" : init.cardSize === "spacious" ? "40px" : "30px"
        );
        document.body.style.setProperty(
          "--card-padding",
          init.cardSize === "compact" ? "18px" : init.cardSize === "spacious" ? "40px" : "30px"
        );

        document.documentElement.style.setProperty(
          "--radius-lg",
          init.cardSize === "compact" ? "16px" : init.cardSize === "spacious" ? "32px" : "24px"
        );
        document.body.style.setProperty(
          "--radius-lg",
          init.cardSize === "compact" ? "16px" : init.cardSize === "spacious" ? "32px" : "24px"
        );

        const activeRgb = isDark ? init.accentRgbDark : init.accentRgbLight;
        document.documentElement.style.setProperty("--accent-rgb", activeRgb);
        document.body.style.setProperty("--accent-rgb", activeRgb);

        document.documentElement.style.setProperty("--accent", `rgb(${activeRgb})`);
        document.body.style.setProperty("--accent", `rgb(${activeRgb})`);

        document.documentElement.style.setProperty("--accent-opacity", init.transparency);
        document.body.style.setProperty("--accent-opacity", init.transparency);

        document.documentElement.style.setProperty("--border-opacity", init.contrast);
        document.body.style.setProperty("--border-opacity", init.contrast);

        // Revert Background colors
        const activeBg = isDark ? init.bgDark : init.bgLight;
        document.documentElement.style.setProperty("--bg", activeBg);
        document.body.style.setProperty("--bg", activeBg);
        document.documentElement.style.setProperty("--bg-secondary", activeBg);
        document.body.style.setProperty("--bg-secondary", activeBg);

        // Revert Glassy toggles
        document.body.classList.toggle("no-glass-cards", !init.glassyCards);
        document.body.classList.toggle("no-glass-buttons", !init.glassyButtons);

        // Revert typography choices
        applyFontFamilyVars(init.fontStyle);
        applyFontWeightVars(init.fontWeight);

        // Revert background image
        if (imgPreset) {
          document.body.classList.add("has-bg-image");
          document.documentElement.style.setProperty("--bg-image", `url(${imgPreset.file})`);
          applyBackgroundPresentation([document.documentElement, document.body], imgPreset);
          document.documentElement.style.setProperty("--bg-surface-rgb", imgPreset.surfaceRgb);
          const initOverlay = (init.bgOverlayOpacity * 0.5).toString();
          document.documentElement.style.setProperty("--bg-overlay-opacity", initOverlay);
          document.body.style.setProperty("--bg-overlay-opacity", initOverlay);
          const initBrightness = Math.pow(Math.max(0, 1 - init.bgOverlayOpacity * 0.5), 4.5);
          document.documentElement.style.setProperty("--bg-brightness", initBrightness.toString());
          document.body.style.setProperty("--bg-brightness", initBrightness.toString());
          document.documentElement.style.setProperty("--accent-rgb", imgPreset.accentRgb);
          document.body.style.setProperty("--accent-rgb", imgPreset.accentRgb);
          document.documentElement.style.setProperty("--accent", `rgb(${imgPreset.accentRgb})`);
          document.body.style.setProperty("--accent", `rgb(${imgPreset.accentRgb})`);
        } else {
          document.body.classList.remove("has-bg-image");
          document.documentElement.style.removeProperty("--bg-image");
          clearBackgroundPresentation([document.documentElement, document.body]);
          document.documentElement.style.removeProperty("--bg-surface-rgb");
          document.documentElement.style.removeProperty("--bg-overlay-opacity");
          document.body.style.removeProperty("--bg-overlay-opacity");
          document.documentElement.style.removeProperty("--bg-brightness");
          document.body.style.removeProperty("--bg-brightness");
        }

        // Revert glass opacity
        document.documentElement.style.setProperty("--glass-opacity", init.glassOpacity.toString());
        document.body.style.setProperty("--glass-opacity", init.glassOpacity.toString());
        applyBackgroundImageBlurVariables(init.backgroundImageBlur, Boolean(imgPreset));
      }
    };
  }, [onBackgroundThemeChange, setDarkMode]);

  // Persist toggle preferences to localStorage
  useEffect(() => {
    localStorage.setItem("prepmatrix_sound_enabled", String(soundEnabled));
    onPreferencesChange?.({ soundEnabled });
  }, [onPreferencesChange, soundEnabled]);

  useEffect(() => {
    if (!confirmDeleteAccount && !showPasswordStep) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (deleteConfirmRef.current && !deleteConfirmRef.current.contains(event.target)) {
        setConfirmDeleteAccount(false);
        setShowPasswordStep(false);
        setDeletePassword("");
        setDeletePasswordError("");
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setConfirmDeleteAccount(false);
        setShowPasswordStep(false);
        setDeletePassword("");
        setDeletePasswordError("");
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [confirmDeleteAccount, showPasswordStep]);

  const applyUpdatedUserProfile = (nextUser) => {
    setUserProfile(nextUser);
    if (onAcademicProfileChange) {
      onAcademicProfileChange(nextUser, { persist: false });
    } else {
      setAcademicLevel?.(nextUser.academicLevel);
      setAcademicTrack?.(nextUser.academicTrack);
    }
  };

  const beginProfileNameEdit = () => {
    if (profileMutationBusy) return;
    setProfileNameDraft(activeProfileDisplayName);
    setEditingProfileName(true);
  };

  const cancelProfileNameEdit = () => {
    if (savingProfileName) return;
    setProfileNameDraft(activeProfileDisplayName);
    setEditingProfileName(false);
  };

  const saveProfileDisplayName = async () => {
    if (profileMutationInFlightRef.current || profileMutationBusy) return;
    const validation = validateAcademicProfileDisplayName(profileNameDraft);
    if (!validation.valid) {
      toast.error(validation.error);
      profileNameInputRef.current?.focus();
      return;
    }
    if (validation.value === activeProfileDisplayName) {
      setProfileNameDraft(validation.value);
      setEditingProfileName(false);
      return;
    }
    if (!activeAcademicProfileSlot?.id || !activeAcademicProfileSlot?.dataId) {
      toast.error("Reload Settings before renaming this profile.");
      return;
    }

    profileMutationInFlightRef.current = true;
    setSavingProfileName(true);
    try {
      const response = await api.updateProfile({
        renameAcademicProfileId: activeAcademicProfileSlot.id,
        renameAcademicProfileDataId: activeAcademicProfileSlot.dataId,
        academicProfileDisplayName: validation.value,
      }, {
        academicProfileId: activeAcademicProfileSlot.dataId,
      });
      setUserProfile(response.user);
      setProfileNameDraft(validation.value);
      setEditingProfileName(false);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("prepmatrix_academic_profile_event", JSON.stringify({
            at: Date.now(),
            metadataOnly: true,
            profileDataId: activeAcademicProfileSlot.dataId,
          }));
        } catch {
          // The server response remains authoritative when browser storage is unavailable.
        }
      }
      toast.success(`Profile renamed to ${validation.value}.`);
    } catch (error) {
      toast.error(error?.message || "Could not rename this profile.");
      profileNameInputRef.current?.focus();
    } finally {
      profileMutationInFlightRef.current = false;
      setSavingProfileName(false);
    }
  };

  const handleProfileNameKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveProfileDisplayName();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelProfileNameEdit();
    }
  };

  const commitProfileSave = async (payload, { academicMutation = false } = {}) => {
    if (profileMutationInFlightRef.current || profileMutationBusy) return false;

    profileMutationInFlightRef.current = true;
    setSavingProfile(true);
    try {
      const response = academicMutation && onCreateAcademicProfile
        ? await onCreateAcademicProfile(payload)
        : await api.updateProfile(payload, { academicProfileId: academicProfileDataId || undefined });
      if (!academicMutation || !onCreateAcademicProfile) {
        applyUpdatedUserProfile(response.user);
      }
      toast.success("Account profile updated successfully!");
      return true;
    } catch (error) {
      toast.error(error?.message || "Failed to update profile.");
      return false;
    } finally {
      profileMutationInFlightRef.current = false;
      setSavingProfile(false);
    }
  };

  // Profile identity changes save immediately; academic-context changes require confirmation.
  const handleSaveAccount = async () => {
    if (
      profileMutationInFlightRef.current
      || profileMutationBusy
    ) return;

    const identityPayload = {
      username,
      age: Number(age) || null,
      institutionName: institutionName.trim(),
      profileImage,
    };
    if (!academicFieldsEditable) {
      await commitProfileSave(identityPayload);
      return;
    }

    if (isSeniorSecondaryClass(grade) && !String(schoolStream || "").trim()) {
      toast.error("Choose or enter the Class 11/12 stream or subject group.");
      return;
    }

    const normalizedAcademic = buildSettingsAcademicSaveProfile(academicDrafts, institutionName);
    const payload = {
      ...identityPayload,
      ...academicProfilePayload(normalizedAcademic),
    };
    const savedAcademicProfile = normalizeAcademicProfile({
      ...userProfile,
      academicLevel: userProfile?.academicLevel || academicLevel,
      academicTrack: userProfile?.academicTrack || academicTrack,
    });
    const changes = getSettingsAcademicProfileChanges(savedAcademicProfile, normalizedAcademic);

    if (changes.length > 0) {
      if (academicActionDismissTimerRef.current) {
        clearTimeout(academicActionDismissTimerRef.current);
        academicActionDismissTimerRef.current = null;
      }
      setPendingAcademicAction({ type: "save", changes, payload });
      setAcademicActionDialogOpen(true);
      return;
    }

    await commitProfileSave(payload);
  };

  const dismissAcademicActionDialog = (plan) => {
    setAcademicActionDialogOpen(false);
    if (academicActionDismissTimerRef.current) {
      clearTimeout(academicActionDismissTimerRef.current);
    }

    const timerId = setTimeout(() => {
      setPendingAcademicAction((current) => (current === plan ? null : current));
      if (academicActionDismissTimerRef.current === timerId) {
        academicActionDismissTimerRef.current = null;
      }
    }, ACADEMIC_CONFIRM_EXIT_MS);
    academicActionDismissTimerRef.current = timerId;
  };

  const handleCancelAcademicAction = () => {
    if (profileMutationBusy) return;
    dismissAcademicActionDialog(pendingAcademicAction);
  };

  const handleConfirmAcademicAction = async () => {
    if (
      !pendingAcademicAction
      || profileMutationInFlightRef.current
      || profileMutationBusy
    ) return;

    if (!academicProfileEditable) {
      dismissAcademicActionDialog(pendingAcademicAction);
      toast.error("Open Parent Corner before changing this academic profile.");
      return;
    }

    const confirmedPlan = pendingAcademicAction;
    const completed = await commitProfileSave(confirmedPlan.payload, { academicMutation: true });
    if (completed) dismissAcademicActionDialog(confirmedPlan);
  };

  const persistProfileImage = async (nextImage) => {
    const previousImage = profileImage;
    setProfileImage(nextImage);

    try {
      const response = await api.updateProfile({ profileImage: nextImage });
      setUserProfile(response.user);
      toast.success(nextImage ? "Profile picture updated." : "Profile picture removed.");
    } catch (error) {
      setProfileImage(previousImage);
      toast.error(error?.message || "Failed to update profile picture.");
    }
  };

  const handleProfileImageChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Profile picture must be under 2 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      persistProfileImage(String(reader.result || ""));
    };
    reader.onerror = () => toast.error("Could not read that image file.");
    reader.readAsDataURL(file);
  };

  const handleRemoveProfileImage = () => {
    persistProfileImage("");
  };

  // Helper to format countdown timer (MM:SS)
  const formatCountdown = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  // Send OTP for forgot password
  const handleSendOtp = async () => {
    try {
      await api.post("/api/auth/send-otp");
      setShowOtpInput(true);
      setIsOtpVerified(false);
      setIsOtpLimitReached(false);
      setOtp("");
      setOtpCountdown(120); // Start 2-minute countdown
      toast.success("OTP sent successfully to your registered email! Please check your inbox.");
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "";
      if (errMsg.includes("Too many OTP requests") || errMsg.includes("limit") || errMsg.includes("429")) {
        setIsOtpLimitReached(true);
        setOtpCountdown(0);
      }
      toast.error(error instanceof Error ? error.message : "Failed to send OTP.");
    }
  };

  // Verify OTP for forgot password
  const handleVerifyOtp = async () => {
    if (otpCountdown === 0 && !isOtpLimitReached) {
      toast.error("OTP has expired. Please click Resend OTP to request a new one.");
      return;
    }
    if (isOtpLimitReached) {
      toast.error("OTP limit reached. Please wait for the lockout window to end.");
      return;
    }
    try {
      if (!otp.trim()) {
        toast.error("Please enter the OTP code first.");
        return;
      }
      await api.post("/api/auth/verify-otp", { otp: otp.trim() });
      setIsOtpVerified(true);
      toast.success("OTP verified successfully! You can now type your new password.");
    } catch (error) {
      setIsOtpVerified(false);
      toast.error(error instanceof Error ? error.message : "Invalid OTP code.");
    }
  };

  // Save security settings
  const handleSaveSecurity = async () => {
    try {
      if (password && !showOtpInput && !currentPassword) {
        toast.error("Please enter your current password first.");
        return;
      }
      if (password && showOtpInput && !isOtpVerified) {
        toast.error("Please verify the OTP sent to your email first.");
        return;
      }
      if (password && password !== confirmPassword) {
        toast.error("Passwords do not match.");
        return;
      }

      const payload = { email };
      if (password) {
        if (showOtpInput) {
          payload.otp = otp;
        } else {
          payload.currentPassword = currentPassword;
        }
        payload.password = password;
        payload.confirmPassword = confirmPassword;
      }

      const response = await api.updateProfile(payload);
      setUserProfile(response.user);
      setCurrentPassword("");
      setOtp("");
      setIsOtpVerified(false);
      setIsOtpLimitReached(false);
      setShowOtpInput(false);
      setOtpCountdown(0);
      setPassword("");
      setConfirmPassword("");
      toast.success(response.passwordChanged ? "Password updated. Other devices were signed out." : "Security credentials updated successfully!");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update security credentials.");
    }
  };

  // Export backup
  const handleExportBackup = () => {
    const data = {
      schemaVersion: 2,
      scope: "active-academic-profile",
      profileContext: {
        academicProfileId: academicProfileDataId,
        label: activeProfileDisplayName || profileContext?.label || "Profile A",
      },
      subjects,
      schedule,
      completed,
      memoryReviewData,
      plannerHistory,
      materialBookmarks,
      resumeBuilder: {
        draft: resumeBuilder?.draft,
        layout: resumeBuilder?.layout,
      },
      goalReminderData,
      goalReminderSettings,
      academicLevel,
      academicTrack,
      darkMode,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const date = new Date().toISOString().split("T")[0];
    a.href = url;
    a.download = `prepmatrix-backup-${date}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Backup exported successfully!");
  };

  // Import backup
  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = JSON.parse(event.target.result);
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          throw new Error("Invalid backup payload.");
        }
        if (onImportActiveProfileWorkspace) {
          await onImportActiveProfileWorkspace(data);
          toast.success("Backup imported into the active academic profile!");
          return;
        }
        if (data.subjects) setSubjects(data.subjects);
        if (data.schedule) setSchedule(data.schedule);
        if (data.completed) setCompleted(data.completed);
        if (data.materialBookmarks) setMaterialBookmarks(normalizeMaterialBookmarks(data.materialBookmarks));
        if (data.resumeBuilder) {
          setResumeBuilder((current) => {
            const imported = normalizeResumeBuilderState(data.resumeBuilder, userProfile);
            return {
              ...imported,
              generationTimestamps: current?.generationTimestamps || [],
              lastGeneratedAt: current?.lastGeneratedAt || null,
            };
          });
        }
        if (data.goalReminderData) setGoalReminderData(normalizePlannerData(data.goalReminderData));
        if (data.goalReminderSettings) setGoalReminderSettings(normalizePlannerSettings(data.goalReminderSettings));
        if (typeof data.darkMode === "boolean") setDarkMode(data.darkMode);
        toast.success("Backup imported and workspace restored!");
      } catch {
        toast.error("Invalid backup file. Please upload a valid JSON file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Reset entire workspace
  const handleResetWorkspace = async () => {
    if (clearingWorkspaceData) return;
    setClearingWorkspaceData(true);
    const resetWorkspace = {
      subjects: [],
      schedule: [],
      completed: [],
      plannerHistory: [],
      memoryReviewData: { schedule: [], completed: [] },
      materialBookmarks: [],
      resumeBuilder: normalizeResumeBuilderState(null, userProfile),
      goalReminderData: normalizePlannerData(DEFAULT_GOAL_REMINDER_DATA),
      goalReminderSettings: normalizePlannerSettings(DEFAULT_GOAL_REMINDER_SETTINGS),
      scheduleStartDate: null,
      darkMode,
    };
    if (onImportActiveProfileWorkspace) {
      try {
        await onImportActiveProfileWorkspace(resetWorkspace);
      } catch (error) {
        toast.error(error?.message || "Could not reset the active academic profile.");
        setClearingWorkspaceData(false);
        return;
      }
      setConfirmReset(false);
      setClearingWorkspaceData(false);
      toast.success("The active academic profile workspace data has been cleared.");
      return;
    }
    setSubjects([]);
    setSchedule([]);
    setCompleted([]);
    setMaterialBookmarks([]);
    setResumeBuilder((current) => ({
      ...normalizeResumeBuilderState(null, userProfile),
      generationTimestamps: current?.generationTimestamps || [],
      lastGeneratedAt: current?.lastGeneratedAt || null,
    }));
    setGoalReminderData(normalizePlannerData(DEFAULT_GOAL_REMINDER_DATA));
    setGoalReminderSettings(normalizePlannerSettings(DEFAULT_GOAL_REMINDER_SETTINGS));
    setConfirmReset(false);
    setClearingWorkspaceData(false);
    toast.success("The active academic profile workspace data has been cleared.");
  };

  const handleClearCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      const result = await clearPrepMatrixAppCaches();
      if (!result.supported) {
        toast.info("This browser does not expose an app cache to clear.");
      } else if (result.cleared === 0) {
        toast.info("PrepMatrix cache is already clear.");
      } else {
        toast.success("PrepMatrix cache cleared. Your study data was not changed.");
      }
    } catch {
      toast.error("Could not clear the PrepMatrix cache. Please try again.");
    } finally {
      setClearingCache(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deletingAccount) return;
    if (!deletePassword.trim()) {
      setDeletePasswordError("Please enter your password.");
      return;
    }
    setDeletePasswordError("");
    setDeletingAccount(true);

    try {
      await api.deleteAccount(deletePassword);
      setConfirmDeleteAccount(false);
      setShowPasswordStep(false);
      setDeletePassword("");
      setDeletePasswordError("");
      setSubjects([]);
      setSchedule([]);
      setCompleted([]);
      setMaterialBookmarks([]);
      setNotification?.("Account deleted successfully.");
      onAccountDeleted?.();
      toast.success("Account deleted successfully.");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Could not delete account.";
      setDeletePasswordError(msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  // Apply appearance styles to DOM
  const applyAppearanceStyles = (theme, font, card, rgbLight, rgbDark, opacity, borderOp, bgL, bgD, glassC, glassB, fontS, fontW, bgImgId, bgOvOpacity, glassOp, bgImageBlur) => {
    // 1. Theme
    localStorage.setItem("prepmatrix_default_theme", theme);
    const imgPreset = resolveBackgroundPresetForProfile(bgImgId, {
      customPreset: customBackgroundPreset || undefined,
      kidsBackgroundsEligible,
    });
    const isDark = resolveEffectiveDarkMode(theme === "dark", Boolean(imgPreset));

    document.body.classList.toggle("dark", isDark);
    document.documentElement.classList.toggle("dark", isDark);

    // 2. Font Size
    localStorage.setItem("prepmatrix_font_size", font);
    document.documentElement.style.setProperty(
      "--base-font-size",
      font === "small" ? "14px" : font === "large" ? "18px" : "16px"
    );
    document.body.style.setProperty(
      "--base-font-size",
      font === "small" ? "14px" : font === "large" ? "18px" : "16px"
    );

    // 3. Card Size
    localStorage.setItem("prepmatrix_card_size", card);
    document.documentElement.style.setProperty(
      "--card-padding",
      card === "compact" ? "18px" : card === "spacious" ? "40px" : "30px"
    );
    document.body.style.setProperty(
      "--card-padding",
      card === "compact" ? "18px" : card === "spacious" ? "40px" : "30px"
    );
    document.documentElement.style.setProperty(
      "--radius-lg",
      card === "compact" ? "16px" : card === "spacious" ? "32px" : "24px"
    );
    document.body.style.setProperty(
      "--radius-lg",
      card === "compact" ? "16px" : card === "spacious" ? "32px" : "24px"
    );

    // 4. Accent Color
    localStorage.setItem("prepmatrix_accent_rgb_light", rgbLight);
    localStorage.setItem("prepmatrix_accent_rgb_dark", rgbDark);
    const activeRgb = isDark ? rgbDark : rgbLight;
    document.documentElement.style.setProperty("--accent-rgb", activeRgb);
    document.body.style.setProperty("--accent-rgb", activeRgb);

    document.documentElement.style.setProperty("--accent", `rgb(${activeRgb})`);
    document.body.style.setProperty("--accent", `rgb(${activeRgb})`);

    // 5. Transparency & Contrast
    localStorage.setItem("prepmatrix_accent_opacity", opacity.toString());
    localStorage.setItem("prepmatrix_border_opacity", borderOp.toString());
    document.documentElement.style.setProperty("--accent-opacity", opacity.toString());
    document.body.style.setProperty("--accent-opacity", opacity.toString());
    document.documentElement.style.setProperty("--border-opacity", borderOp.toString());
    document.body.style.setProperty("--border-opacity", borderOp.toString());

    // 6. Background colors
    localStorage.setItem("prepmatrix_bg_light", bgL);
    localStorage.setItem("prepmatrix_bg_dark", bgD);
    const activeBg = isDark ? bgD : bgL;
    document.documentElement.style.setProperty("--bg", activeBg);
    document.body.style.setProperty("--bg", activeBg);
    document.documentElement.style.setProperty("--bg-secondary", activeBg);
    document.body.style.setProperty("--bg-secondary", activeBg);

    // 7. Glassy states
    localStorage.setItem("prepmatrix_glassy_panels", String(glassC));
    localStorage.setItem("prepmatrix_glassy_buttons", String(glassB));
    document.body.classList.toggle("no-glass-cards", !glassC);
    document.body.classList.toggle("no-glass-buttons", !glassB);

    // 8. Typography choices
    localStorage.setItem("prepmatrix_font_style", fontS);
    localStorage.setItem("prepmatrix_font_weight", fontW);
    applyFontFamilyVars(fontS);
    applyFontWeightVars(fontW);

    const preserveIneligibleKidsTheme = isKidsBackgroundPresetId(bgImgId)
      && !kidsBackgroundsEligible;
    if (!preserveIneligibleKidsTheme) {
      localStorage.setItem("prepmatrix_bg_image_id", imgPreset ? bgImgId : "");
    }
    localStorage.setItem("prepmatrix_bg_overlay_opacity", String(bgOvOpacity));
    localStorage.setItem("prepmatrix_glass_opacity", String(glassOp));
    const normalizedBackgroundImageBlur = normalizeBackgroundImageBlurPx(bgImageBlur);
    localStorage.setItem(BACKGROUND_IMAGE_BLUR_STORAGE_KEY, String(normalizedBackgroundImageBlur));
    document.documentElement.style.setProperty("--glass-opacity", String(glassOp));
    document.body.style.setProperty("--glass-opacity", String(glassOp));
    applyBackgroundImageBlurVariables(normalizedBackgroundImageBlur, Boolean(imgPreset));

    if (imgPreset) {
      document.body.classList.add("has-bg-image");
      document.documentElement.style.setProperty("--bg-image", `url(${imgPreset.file})`);
      applyBackgroundPresentation([document.documentElement, document.body], imgPreset);
      document.documentElement.style.setProperty("--bg-surface-rgb", imgPreset.surfaceRgb);
      const saveOverlay = (bgOvOpacity * 0.5).toString();
      document.documentElement.style.setProperty("--bg-overlay-opacity", saveOverlay);
      document.body.style.setProperty("--bg-overlay-opacity", saveOverlay);
      const saveBrightness = Math.pow(Math.max(0, 1 - bgOvOpacity * 0.5), 4.5);
      document.documentElement.style.setProperty("--bg-brightness", saveBrightness.toString());
      document.body.style.setProperty("--bg-brightness", saveBrightness.toString());
      document.documentElement.style.setProperty("--accent-rgb", imgPreset.accentRgb);
      document.body.style.setProperty("--accent-rgb", imgPreset.accentRgb);
      document.documentElement.style.setProperty("--accent", `rgb(${imgPreset.accentRgb})`);
      document.body.style.setProperty("--accent", `rgb(${imgPreset.accentRgb})`);
    } else {
      document.body.classList.remove("has-bg-image");
      document.documentElement.style.removeProperty("--bg-image");
      clearBackgroundPresentation([document.documentElement, document.body]);
      document.documentElement.style.removeProperty("--bg-surface-rgb");
      document.documentElement.style.removeProperty("--bg-overlay-opacity");
      document.body.style.removeProperty("--bg-overlay-opacity");
      document.documentElement.style.removeProperty("--bg-brightness");
      document.body.style.removeProperty("--bg-brightness");
    }
  };

  const persistCustomBackground = () => {
    if (!customBackgroundPreset) return true;
    localStorage.setItem(CUSTOM_BACKGROUND_DATA_STORAGE_KEY, customBackgroundPreset.file);
    localStorage.setItem(CUSTOM_BACKGROUND_ACCENT_STORAGE_KEY, customBackgroundPreset.accentRgb);
    localStorage.setItem(CUSTOM_BACKGROUND_SURFACE_STORAGE_KEY, customBackgroundPreset.surfaceRgb);
    localStorage.setItem(CUSTOM_BACKGROUND_LAYOUT_STORAGE_KEY, JSON.stringify(customBackgroundPreset.layout));
    return true;
  };

  const selectBackgroundTheme = (nextId, nextCustomPreset = customBackgroundPreset) => {
    const nextPreset = resolveBackgroundPresetForProfile(nextId, {
      customPreset: nextCustomPreset || undefined,
      kidsBackgroundsEligible,
    });
    const resolvedId = nextPreset ? nextId : "";
    runBackgroundThemeTransition(() => {
      if (nextId === CUSTOM_BACKGROUND_ID && nextPreset) {
        setCustomBackgroundPreset(nextPreset);
      }
      setBgImageId(resolvedId);
      onBackgroundThemeChange?.(resolvedId, Boolean(nextPreset));

      const isDark = resolveEffectiveDarkMode(darkMode, Boolean(nextPreset));
      document.body.classList.toggle("dark", isDark);
      document.documentElement.classList.toggle("dark", isDark);
      if (nextPreset) {
        document.body.classList.add("has-bg-image");
        document.documentElement.style.setProperty("--bg-image", `url(${nextPreset.file})`);
        applyBackgroundPresentation([document.documentElement, document.body], nextPreset);
        document.documentElement.style.setProperty("--bg-surface-rgb", nextPreset.surfaceRgb);
        const mappedOverlay = (bgOverlayOpacity * 0.5).toString();
        const brightness = Math.pow(Math.max(0, 1 - bgOverlayOpacity * 0.5), 4.5);
        document.documentElement.style.setProperty("--bg-overlay-opacity", mappedOverlay);
        document.body.style.setProperty("--bg-overlay-opacity", mappedOverlay);
        document.documentElement.style.setProperty("--bg-brightness", brightness.toString());
        document.body.style.setProperty("--bg-brightness", brightness.toString());
        document.documentElement.style.setProperty("--accent-rgb", nextPreset.accentRgb);
        document.body.style.setProperty("--accent-rgb", nextPreset.accentRgb);
        document.documentElement.style.setProperty("--accent", `rgb(${nextPreset.accentRgb})`);
        document.body.style.setProperty("--accent", `rgb(${nextPreset.accentRgb})`);
      } else {
        const activeRgb = isDark ? accentRgbDark : accentRgbLight;
        document.body.classList.remove("has-bg-image");
        document.documentElement.style.removeProperty("--bg-image");
        clearBackgroundPresentation([document.documentElement, document.body]);
        document.documentElement.style.removeProperty("--bg-surface-rgb");
        document.documentElement.style.removeProperty("--bg-overlay-opacity");
        document.body.style.removeProperty("--bg-overlay-opacity");
        document.documentElement.style.removeProperty("--bg-brightness");
        document.body.style.removeProperty("--bg-brightness");
        document.documentElement.style.setProperty("--accent-rgb", activeRgb);
        document.body.style.setProperty("--accent-rgb", activeRgb);
        document.documentElement.style.setProperty("--accent", `rgb(${activeRgb})`);
        document.body.style.setProperty("--accent", `rgb(${activeRgb})`);
      }
      applyBackgroundImageBlurVariables(backgroundImageBlur, Boolean(nextPreset));
    });
  };

  const handleCustomBackgroundChange = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const requestId = customBackgroundRequestRef.current + 1;
    customBackgroundRequestRef.current = requestId;
    const requestIsCurrent = () => (
      customBackgroundMountedRef.current
      && customBackgroundRequestRef.current === requestId
    );
    setCustomBackgroundBusy(true);
    setCustomBackgroundStatus("Preparing your image for this device...");
    try {
      const preparedImage = await prepareCustomBackgroundImage(file);
      if (!requestIsCurrent()) return;
      const preset = createCustomBackgroundPreset(preparedImage);
      if (!preset) throw new Error("That image could not be used as a background.");
      selectBackgroundTheme(CUSTOM_BACKGROUND_ID, preset);
      setCustomBackgroundStatus(
        preset.layout.faceAware
          ? "Faces found. Smart framing will keep everyone visible. Save appearance to keep it on this device."
          : preset.layout.mode === "contain"
            ? "Full-image framing ready. Save appearance to keep it on this device."
            : "Custom background ready. Save appearance to keep it on this device.",
      );
    } catch (error) {
      if (!requestIsCurrent()) return;
      const message = error instanceof Error ? error.message : "That image could not be used.";
      setCustomBackgroundStatus(message);
      toast.error(message);
    } finally {
      if (requestIsCurrent()) setCustomBackgroundBusy(false);
    }
  };

  // Save appearance settings
  const handleSaveAppearance = () => {
    if (customBackgroundBusy) {
      toast.info("Wait for your custom background to finish preparing.");
      return;
    }
    if (bgImageId === CUSTOM_BACKGROUND_ID && !customBackgroundPreset) {
      savedRef.current = false;
      setCustomBackgroundStatus("Choose a custom image before saving this theme.");
      toast.error("Choose a custom background image first.");
      return;
    }

    savedRef.current = false;
    let persistedBgImageId = bgImageId;
    try {
      runAppearanceStorageTransaction(localStorage, () => {
        if (persistCustomBackground() === false) {
          throw new Error("Custom background storage failed.");
        }

        applyAppearanceStyles(
          darkMode ? "dark" : "light",
          fontSize,
          cardSize,
          accentRgbLight,
          accentRgbDark,
          transparency,
          contrast,
          bgLight,
          bgDark,
          glassyCards,
          glassyButtons,
          fontFamilyStyle,
          fontWeightStyle,
          bgImageId,
          bgOverlayOpacity,
          glassOpacity,
          backgroundImageBlur
        );
        persistedBgImageId = localStorage.getItem("prepmatrix_bg_image_id") || "";
      });
    } catch {
      savedRef.current = false;
      if (bgImageId === CUSTOM_BACKGROUND_ID) {
        setCustomBackgroundStatus("Appearance changes were not saved. Your previous settings are still available.");
      }
      toast.error("Could not save appearance settings. Your previous saved settings were restored.");
      return;
    }

    initialSettings.current = {
      darkMode,
      fontSize,
      cardSize,
      accentRgbLight,
      accentRgbDark,
      transparency,
      contrast,
      bgLight,
      bgDark,
      glassyCards,
      glassyButtons,
      fontStyle: fontFamilyStyle,
      fontWeight: fontWeightStyle,
      bgImageId: persistedBgImageId,
      bgOverlayOpacity,
      glassOpacity,
      backgroundImageBlur: normalizeBackgroundImageBlurPx(backgroundImageBlur),
      kidsBackgroundsEligible,
    };
    savedRef.current = true;
    const persistedBackgroundPreset = resolveBackgroundPresetForProfile(persistedBgImageId, {
      customPreset: customBackgroundPreset || undefined,
      kidsBackgroundsEligible,
    });
    onBackgroundThemeChange?.(persistedBgImageId, Boolean(persistedBackgroundPreset));
    onPreferencesChange?.();

    toast.success("Appearance configurations applied successfully!");
  };

  const handleSelectPreset = (preset) => {
    setAccentRgbLight(preset.light);
    setAccentRgbDark(preset.dark);
  };

  const isButtonDisabled = (() => {
    if (password || confirmPassword) {
      return !password || !confirmPassword || password !== confirmPassword;
    }
    if (email !== userProfile?.email) {
      return false;
    }
    return true;
  })();

  return (
    <section
      aria-label={settingsTitle}
      className={`settings-page route-stage${settingsSection === "home" ? " settings-page--home" : ""}${settingsPageFixed ? " settings-page--fixed" : ""}`}
    >
      {settingsSection === "home" && (
        <div className="compact-intro">
          <h2 ref={settingsTitleRef} tabIndex={-1}>Settings</h2>
        </div>
      )}

      {settingsSection === "home" ? (
        <div className="settings-home">
          <section
            aria-label="Monthly AI credits"
            className={`settings-credit-summary${creditsLow ? " is-low" : ""}`}
          >
            <CometDial
              accent="var(--settings-credit-tone)"
              className="settings-credit-dial"
              ink="var(--text)"
              label={creditsKnown
                ? `${creditsRemaining} of ${creditsLimit} AI credits remaining`
                : "AI credit balance unavailable"}
              max={creditsLimit}
              min={0}
              readOnly
              size={156}
              sweep={320}
              thickness={8}
              unit=""
              value={creditsRemaining}
            >
              <div className="settings-credit-dial-readout">
                <strong>{creditsKnown ? creditsRemaining : "—"}</strong>
                <span>{creditsKnown
                  ? `credit${creditsRemaining === 1 ? "" : "s"} left`
                  : "credits"}</span>
              </div>
            </CometDial>
            <div className="settings-credit-copy">
              <span className="settings-credit-kicker">{isPersonal ? "PREPMATRIX AI CREDITS" : "AI CREDITS"}</span>
              <h3>{isPersonal ? "Personal key active" : "Monthly allowance"}</h3>
              {!creditsKnown && <p>{creditsLoading
                ? "Checking your AI credit balance…"
                : "Your AI credit balance is unavailable."}</p>}
              <div className="settings-credit-totals" aria-label="AI credit usage">
                <span><strong>{creditsKnown ? creditsUsed : "—"}</strong> used</span>
                <span><strong>{creditsKnown ? creditsProcessing : "—"}</strong> processing</span>
                <span><strong>{creditsKnown ? creditsLimit : "—"}</strong> total</span>
              </div>
              {(isPersonal || (creditsKnown && creditsRemaining === 0 && creditsQuota.personalAllowed)) && (
                <Link
                  className="settings-credit-link"
                  to={`/settings?section=data-security&ai=${isPersonal ? "manage" : "personal"}`}
                >
                  {isPersonal ? "Manage API key" : "Add API key"} <ArrowRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>
          </section>
          <nav className="settings-home-cards" aria-label="Settings sections">
            {SETTINGS_SECTIONS.map(({ id, title }) => (
              <Link
                className={`settings-home-card settings-home-card--${id}`}
                key={id}
                to={`/settings?section=${id}`}
              >
                {title}
              </Link>
            ))}
          </nav>
        </div>
      ) : (
        <div className={`settings-subpage settings-subpage--${settingsSection}`}>
          <Link className="settings-back-link" to="/settings">
            <ArrowLeft aria-hidden="true" size={16} /> Back to Settings
          </Link>
          <div className="settings-subpage-content" ref={settingsContentRef}>
            {settingsSection === "profile" && (
              <div
                className={`card settings-card settings-account-card${profileCardHighlighted ? " is-arrival-highlighted" : ""}`}
                ref={profileCardRef}
                style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
              >
                <div className="settings-account-header">
                  <div className="settings-account-copy">
                    <div className="settings-account-title-row">
                      <h3 ref={settingsTitleRef} tabIndex={-1}>
                        <User size={20} className="status-success" /> Profile & Information
                      </h3>
                      <SettingsProfileInfo />
                    </div>
                  </div>

                  <div className="profile-photo-control">
                    <input
                      accept="image/*"
                      aria-label="Upload profile picture"
                      className="profile-photo-input"
                      onChange={handleProfileImageChange}
                      ref={profileImageInputRef}
                      type="file"
                    />
                    <button
                      aria-label={profileImage ? "Change profile picture" : "Upload profile picture"}
                      className={`profile-photo-circle${profileImage ? " has-image" : ""}`}
                      onClick={() => profileImageInputRef.current?.click()}
                      title={profileImage ? "Change profile picture" : "Upload profile picture"}
                      type="button"
                    >
                      {profileImage ? (
                        <img alt="Profile" src={profileImage} />
                      ) : (
                        <User size={22} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      aria-label={profileImage ? "Remove profile picture" : "Upload profile picture"}
                      className={`profile-photo-mini-action${profileImage ? " delete" : " edit"}`}
                      onClick={profileImage ? handleRemoveProfileImage : () => profileImageInputRef.current?.click()}
                      title={profileImage ? "Remove profile picture" : "Upload profile picture"}
                      type="button"
                    >
                      {profileImage ? <Trash2 size={10} strokeWidth={2.4} /> : <Pencil size={10} strokeWidth={2.4} />}
                    </button>
                  </div>
                </div>

                <div className="settings-profile-slot-bar">
                  <div className="settings-profile-slot-heading">
                    <div aria-live="polite" className="settings-profile-current-status">
                      <span>Current:</span>
                      {editingProfileName ? (
                        <div className="settings-profile-name-editor">
                          <input
                            aria-label="Profile name"
                            disabled={savingProfileName}
                            maxLength={ACADEMIC_PROFILE_DISPLAY_NAME_MAX_LENGTH}
                            onChange={(event) => setProfileNameDraft(event.target.value)}
                            onKeyDown={handleProfileNameKeyDown}
                            ref={profileNameInputRef}
                            value={profileNameDraft}
                          />
                          <button aria-label="Save profile name" className="settings-profile-name-action is-save" disabled={savingProfileName} onClick={saveProfileDisplayName} title="Save profile name" type="button">
                            <Check aria-hidden="true" size={13} />
                          </button>
                          <button aria-label="Cancel profile name edit" className="settings-profile-name-action" disabled={savingProfileName} onClick={cancelProfileNameEdit} title="Cancel" type="button">
                            <X aria-hidden="true" size={13} />
                          </button>
                        </div>
                      ) : (
                        <span className="settings-profile-current-name">
                          <strong>{activeProfileDisplayName}</strong>
                          <button
                            aria-label={`Rename ${activeProfileDisplayName}`}
                            className="settings-profile-name-action is-edit"
                            disabled={profileMutationBusy}
                            onClick={beginProfileNameEdit}
                            title="Rename profile"
                            type="button"
                          >
                            <Pencil aria-hidden="true" size={14} strokeWidth={2.4} />
                          </button>
                        </span>
                      )}
                    </div>
                    {!editingProfileName ? (
                      <Link
                        aria-label="Learn how academic profiles work"
                        className="settings-profile-know-more"
                        to={ACADEMIC_PROFILE_GUIDE_ROUTE}
                      >
                        Know more <ArrowRight aria-hidden="true" size={12} />
                      </Link>
                    ) : null}
                  </div>
                </div>

                <div className="form-grid">
                  <label className="field-stack">
                    <span>Full Name</span>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="User name"
                    />
                  </label>
                  <label className="field-stack">
                    <span>Age</span>
                    <input
                      type="number"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="Age"
                    />
                  </label>
                </div>

                <div className="form-grid">
                  <label className="field-stack">
                    <span>Academic Stage</span>
                    <select
                      disabled={!academicFieldsEditable}
                      value={educationStage}
                      onChange={(e) => handleEducationStageChange(e.target.value)}
                    >
                      {[...new Set([educationStage, ...ACADEMIC_LEVEL_OPTIONS].filter(Boolean))].map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field-stack">
                    <span>Institution Name</span>
                    <input
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      placeholder="e.g. Stanford University"
                    />
                  </label>
                </div>

                <div className="form-grid">
                  {isSchoolAcademicLevel(educationStage) ? (
                    <label className="field-stack">
                      <span>Grade / Class</span>
                      <select
                        disabled={!academicFieldsEditable}
                        value={grade}
                        onChange={(e) => updateAcademicDraft({ grade: e.target.value })}
                      >
                        <option value="">Select class</option>
                        {[...new Set([grade, ...SCHOOL_CLASS_OPTIONS].filter(Boolean))].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="field-stack">
                      <span>Degree / Major</span>
                      <input
                        disabled={!academicFieldsEditable}
                        value={degree}
                        onChange={(e) => updateAcademicDraft({ degree: e.target.value })}
                        placeholder="e.g. B.Tech IT, MBBS, LLB, M.Sc"
                      />
                    </label>
                  )}
                  <label className="field-stack">
                    <span>{isSchoolAcademicLevel(educationStage) ? "Board / Curriculum" : "Field / Stream"}</span>
                    <select disabled={!academicFieldsEditable} value={profileTrack} onChange={(e) => updateAcademicDraft({ academicTrack: e.target.value })}>
                      {[...new Set([profileTrack, ...TRACK_OPTIONS].filter(Boolean))].map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                </div>

                {isSchoolAcademicLevel(educationStage) && isSeniorSecondaryClass(grade) ? (
                  <label className="field-stack">
                    <span>Stream / Subject Group</span>
                    <input
                      disabled={!academicFieldsEditable}
                      list="settings-senior-stream-options"
                      value={schoolStream}
                      onChange={(e) => updateAcademicDraft({ schoolStream: e.target.value })}
                      placeholder="Choose or type a stream"
                    />
                    <datalist id="settings-senior-stream-options">
                      {SENIOR_SECONDARY_STREAM_OPTIONS.map((option) => (
                        <option key={option} value={option} />
                      ))}
                    </datalist>
                  </label>
                ) : null}

                {youngKidsMode && !hasTwoProfiles ? (
                  <div className="academic-profile-note settings-academic-profile-note" role="note">
                    <p>
                      {!academicProfileEditable
                        ? "Open Parent Corner before changing this account's academic profile."
                        : "Parent Corner is open. You can correct this account's registered stage, class, and curriculum here."}
                    </p>
                  </div>
                ) : null}

                {!isSchoolAcademicLevel(educationStage) && (
                  <label className="field-stack">
                    <span>Specialization / Department</span>
                    <input
                      disabled={!academicFieldsEditable}
                      list="settings-department-options"
                      value={department}
                      onChange={(e) => updateAcademicDraft({ department: e.target.value })}
                      placeholder="e.g. Information Technology, Cardiology, Constitutional Law"
                    />
                    <datalist id="settings-department-options">
                      {DEPARTMENT_OPTIONS.map((option) => <option key={option} value={option} />)}
                    </datalist>
                  </label>
                )}

                <div className="settings-account-actions">
                  <button
                    ref={profileSaveButtonRef}
                    onClick={handleSaveAccount}
                    disabled={profileMutationBusy}
                    style={{ display: "flex", alignItems: "center", gap: "8px", opacity: savingProfile ? 0.6 : 1 }}
                    type="button"
                  >
                    <Save size={16} /> {savingProfile ? "Saving..." : "Save Profile"}
                  </button>
                </div>
              </div>
            )}
            {settingsSection === "system" && (
              <div
                className="card dashboard-full-span settings-card settings-system-card"
                style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
              >
                <div>
                  <h3 ref={settingsTitleRef} tabIndex={-1} style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                    <Settings2 size={20} className="status-success" /> System Preferences & Toggles
                  </h3>
                </div>

                {youngKidsMode && kidsParentAccess?.unlocked ? (
                  <KidsPerformanceSettings
                    onLocked={onKidsParentLocked}
                    onParentAccessChange={onKidsParentAccessChange}
                    userProfile={userProfile}
                  />
                ) : null}

                <div className="settings-auto-hide-topbar">
                  <ToggleSwitch
                    checked={autoHideTopBar}
                    onChange={(next) => onAutoHideTopBarChange?.(next)}
                    label="Auto-hide Top Bar"
                    subtitle="Hide the top bar until you move the cursor to the top edge of the screen."
                  />
                </div>

                <div className="settings-auto-lock">
                  <ToggleSwitch
                    checked={autoLockEnabled}
                    onChange={(next) => onAutoLockEnabledChange?.(next)}
                    label="Auto-lock app"
                    subtitle="Lock PrepMatrix after the selected period of inactivity. Keyboard, mouse, or touch activity restarts the countdown."
                    trailingControl={autoLockEnabled ? (
                      <label className="settings-auto-lock-minute-control">
                        <input
                          aria-label="Auto-lock duration in minutes"
                          id="settings-auto-lock-minutes"
                          inputMode="numeric"
                          max={AUTO_LOCK_MAX_MINUTES}
                          min={AUTO_LOCK_MIN_MINUTES}
                          onBlur={commitAutoLockMinutes}
                          onChange={(event) => setAutoLockMinutesDraft(event.target.value)}
                          onKeyDown={handleAutoLockMinutesKeyDown}
                          step="1"
                          type="number"
                          value={autoLockMinutesDraft}
                        />
                        <span aria-hidden="true">mins</span>
                      </label>
                    ) : null}
                  />
                </div>

                <ToggleSwitch
                  checked={soundEnabled}
                  onChange={setSoundEnabled}
                  label="Completion Sound Effects"
                  subtitle="Play audio chimes when completing scheduled days"
                />


                <ToggleSwitch
                  checked={wakeMode}
                  onChange={toggleWakeMode}
                  label="Wake Mode (Hands-Free)"
                  subtitle='Keep wake mode on while the app is open. Say Hey Prep, Prep Matrix, or Hey PrepMatrix followed by a command or question.'
                />

                <div className="assistant-voice-row">
                  <section aria-labelledby="assistant-voice-title" className="assistant-voice-settings">
                    <div className="assistant-voice-heading">
                      <span className="assistant-voice-icon">
                        <Mic aria-hidden="true" size={16} />
                      </span>
                      <div>
                        <strong id="assistant-voice-title">Assistant voice</strong>
                        <p>Choose your voice and fine-tune how it sounds.</p>
                      </div>
                    </div>

                    <div aria-label="Preferred assistant voice" className="assistant-voice-style" role="group">
                      {["female", "male"].map((voiceStyle) => (
                        <button
                          aria-pressed={assistantVoicePreferences.voiceStyle === voiceStyle}
                          className={assistantVoicePreferences.voiceStyle === voiceStyle ? "is-active" : ""}
                          key={voiceStyle}
                          onClick={() => updateVoicePreference("voiceStyle", voiceStyle)}
                          type="button"
                        >
                          {voiceStyle === "female" ? "Female" : "Male"}
                        </button>
                      ))}
                    </div>

                    <div className="assistant-voice-modifiers">
                      <SettingsWakeControl
                        className="assistant-voice-range"
                        gap={2}
                        height={28}
                        restHeight={6}
                        displayValue={`${assistantVoicePreferences.rate.toFixed(2)}x`}
                        formatValue={(value) => `${value.toFixed(2)} times speed`}
                        label="Speed"
                        max={VOICE_RATE_MAX}
                        min={VOICE_RATE_MIN}
                        onChange={(value) => updateVoicePreference("rate", value)}
                        onInteractionEnd={(value) => handleVoicePreview({ rate: value })}
                        step={0.1}
                        value={assistantVoicePreferences.rate}
                      />

                      <SettingsWakeControl
                        className="assistant-voice-range"
                        gap={2}
                        height={28}
                        restHeight={6}
                        displayValue={`${Math.round(assistantVoicePreferences.pitch * 100)}%`}
                        formatValue={(value) => `${Math.round(value * 100)} percent pitch`}
                        label="Pitch"
                        max={VOICE_PITCH_MAX}
                        min={VOICE_PITCH_MIN}
                        onChange={(value) => updateVoicePreference("pitch", value)}
                        onInteractionEnd={(value) => handleVoicePreview({ pitch: value })}
                        step={0.1}
                        value={assistantVoicePreferences.pitch}
                      />

                      <SettingsWakeControl
                        className="assistant-voice-range"
                        gap={2}
                        height={28}
                        restHeight={6}
                        displayValue={`${Math.round(assistantVoicePreferences.volume * 100)}%`}
                        formatValue={(value) => `${Math.round(value * 100)} percent volume`}
                        label="Volume"
                        max={VOICE_VOLUME_MAX}
                        min={VOICE_VOLUME_MIN}
                        onChange={(value) => updateVoicePreference("volume", value)}
                        onInteractionEnd={(value) => handleVoicePreview({ volume: value })}
                        step={0.05}
                        value={assistantVoicePreferences.volume}
                      />
                    </div>

                    <div className="assistant-voice-footer">
                      <p aria-live="polite">
                        <span>Active browser voice</span>
                        <strong>{activeVoiceName || "Browser default voice"}</strong>
                      </p>
                      <button
                        className="secondary-btn assistant-voice-preview-btn"
                        disabled={!onPreviewVoice}
                        onClick={() => handleVoicePreview()}
                        type="button"
                      >
                        <Volume2 aria-hidden="true" size={14} />
                        Preview voice
                      </button>
                    </div>
                  </section>
                  <AssistantVoiceSticker voiceStyle={assistantVoicePreferences.voiceStyle} />
                </div>

                <div aria-live="polite" className="notification-setting">
                  <ToggleSwitch
                    checked={notificationToggleChecked}
                    onChange={toggleNotifications}
                    disabled={notificationToggleDisabled}
                    label="Action Alerts (Push Notifications)"
                    labelAccessory={notificationsEnabled && notificationStatus === "connected" ? <SettingsActionAlertsInfo /> : null}
                    subtitle={notificationSubtitle}
                    trailingControl={notificationsEnabled && notificationStatus === "connected" ? (
                      <button
                        aria-label={notificationTestBusy ? "Sending test notification" : "Send test notification"}
                        aria-busy={notificationTestBusy}
                        className="secondary-btn notification-test-btn"
                        disabled={notificationTestBusy || notificationsBusy}
                        onClick={sendTestNotification}
                        title="Verify system notification delivery"
                        type="button"
                      >
                        <BellRing aria-hidden="true" size={12} />
                        {notificationTestBusy ? "Sending..." : "Test notification"}
                      </button>
                    ) : null}
                  />
                </div>
              </div>
            )}
            {settingsSection === "appearance" && (
              <div className="card dashboard-full-span settings-card settings-appearance-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <h3 ref={settingsTitleRef} tabIndex={-1} style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                    <Palette size={20} className="status-success" /> Appearance & Layout
                  </h3>
                </div>

                {/* Background Image Picker */}
                <div className="settings-appearance-section" style={{ borderBottom: "1px solid var(--border)", paddingBottom: "18px" }}>
                  <div className="background-theme-heading-row">
                    <span className="card-subtext background-theme-heading">
                      <ImageIcon aria-hidden="true" size={14} /> Background Theme
                    </span>
                    <div className="background-theme-actions">
                      {kidsBackgroundsEligible && (
                        <button
                          aria-pressed={kidsGalleryActive}
                          className="background-theme-action-btn"
                          onClick={() => setShowKidsBackgrounds((current) => !current)}
                          type="button"
                        >
                          {kidsGalleryActive ? "Default themes" : "Suggest for kids"}
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Choose a custom background image"
                    className="custom-background-input"
                    onChange={handleCustomBackgroundChange}
                    ref={customBackgroundInputRef}
                    type="file"
                  />
                  {kidsGalleryActive && (
                    <p className="card-subtext" style={{ marginBottom: "12px", fontSize: "0.82rem" }}>
                      Pick a playful background chosen for younger learners, or upload your own image.
                    </p>
                  )}
                  {customBackgroundStatus && (
                    <p aria-live="polite" className="custom-background-status" id="custom-background-status">
                      {customBackgroundStatus}
                    </p>
                  )}
                  <div
                    className={`settings-bg-presets-grid ${kidsGalleryActive ? "is-kids-gallery" : "is-default-gallery"}`}
                    key={kidsGalleryActive ? "kids-backgrounds" : "default-backgrounds"}
                    style={{ display: "grid", overflowX: "hidden", padding: "0 2px 6px", minWidth: 0 }}
                  >
                    {/* None / Color Palette option */}
                    {!kidsGalleryActive && <button
                      aria-label="Use the color palette background"
                      aria-pressed={bgImageId === ""}
                      onClick={() => selectBackgroundTheme("")}
                      type="button"
                      className="bg-palette-thumbnail-btn"
                      style={{
                        aspectRatio: "16 / 10",
                        border: bgImageId === "" ? "2.5px solid var(--accent)" : "1.5px solid var(--border)",
                        borderRadius: "12px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        position: "relative",
                        overflow: "hidden",
                        fontSize: "0.78rem",
                        color: "var(--text)",
                        fontWeight: 600,
                        gap: "5px",
                        transition: "all 0.2s ease",
                      }}
                    >
                      <Palette size={15} /> Color Palette
                      {bgImageId === "" && <Check size={12} style={{ position: "absolute", top: "5px", right: "5px", color: "var(--accent)" }} />}
                    </button>}

                    {/* Image thumbnails */}
                    {displayedBackgroundPresets.map((preset) => {
                      const isActive = bgImageId === preset.id;
                      return (
                        <button
                          aria-label={`Use ${preset.name} background`}
                          aria-pressed={isActive}
                          key={preset.id}
                          onClick={() => selectBackgroundTheme(preset.id, preset)}
                          type="button"
                          className={`bg-preset-thumbnail-btn bg-preset-${preset.id}`}
                          style={{
                            "--background-thumbnail-image": `url("${preset.file}")`,
                            ...getBackgroundThumbnailPresentationVariables(preset),
                            aspectRatio: "16 / 10",
                            border: isActive ? `2.5px solid rgb(${preset.accentRgb})` : "1.5px solid var(--border)",
                            borderRadius: "12px",
                            cursor: "pointer",
                            position: "relative",
                            overflow: "hidden",
                            padding: 0,
                            transition: "all 0.2s ease",
                            boxShadow: isActive ? `0 0 0 1px rgb(${preset.accentRgb}), 0 4px 12px rgba(${preset.accentRgb}, 0.25)` : "none",
                          }}
                        >
                          <span style={{
                            position: "absolute",
                            bottom: 0,
                            left: 0,
                            right: 0,
                            padding: "16px 8px 5px",
                            background: "transparent",
                            color: "#fff",
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            textAlign: "left",
                            letterSpacing: "0.02em",
                          }}>
                            {preset.name}
                          </span>
                          {isActive && <Check size={13} style={{ position: "absolute", top: "5px", right: "5px", color: "#fff", filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.6))" }} />}
                        </button>
                      );
                    })}

                    <button
                      aria-describedby={customBackgroundStatus ? "custom-background-status" : undefined}
                      aria-label={customBackgroundPreset ? "Change custom background image" : "Choose a custom background image"}
                      aria-pressed={bgImageId === CUSTOM_BACKGROUND_ID}
                      className={`${customBackgroundPreset ? "bg-preset-thumbnail-btn" : "bg-palette-thumbnail-btn is-empty"} bg-custom-background-card`}
                      disabled={customBackgroundBusy}
                      onClick={() => customBackgroundInputRef.current?.click()}
                      style={{
                        ...(customBackgroundPreset ? {
                          "--background-thumbnail-image": `url("${customBackgroundPreset.file}")`,
                          ...getBackgroundThumbnailPresentationVariables(customBackgroundPreset),
                        } : {}),
                        aspectRatio: "16 / 10",
                        border: bgImageId === CUSTOM_BACKGROUND_ID
                          ? `2.5px solid rgb(${customBackgroundPreset?.accentRgb || accentRgbDark})`
                          : "1.5px solid var(--border)",
                        borderRadius: "12px",
                        cursor: customBackgroundBusy ? "wait" : "pointer",
                        position: "relative",
                        overflow: "hidden",
                        padding: 0,
                        transition: "all 0.2s ease",
                        boxShadow: bgImageId === CUSTOM_BACKGROUND_ID
                          ? `0 0 0 1px rgb(${customBackgroundPreset?.accentRgb || accentRgbDark}), 0 4px 12px rgba(${customBackgroundPreset?.accentRgb || accentRgbDark}, 0.25)`
                          : "none",
                      }}
                      title={customBackgroundPreset ? "Choose a different custom background" : "Upload a custom background"}
                      type="button"
                    >
                      {!customBackgroundPreset && <Upload aria-hidden="true" size={15} />}
                      <span>
                        {customBackgroundBusy
                          ? "Preparing..."
                          : customBackgroundPreset
                            ? "My Background"
                            : "Custom"}
                      </span>
                      {bgImageId === CUSTOM_BACKGROUND_ID && (
                        <Check
                          aria-hidden="true"
                          size={13}
                          style={{
                            position: "absolute",
                            top: "5px",
                            right: "5px",
                            color: "#fff",
                            filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.6))",
                          }}
                        />
                      )}
                    </button>
                  </div>

                </div>

                <div className="workspace-grid settings-appearance-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>

                  {/* Left Column: Layout & Typography */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                    <div className="form-grid">
                      <label className="field-stack">
                        <span>Font Scale</span>
                        <select
                          value={fontSize}
                          onChange={(e) => setFontSize(e.target.value)}
                        >
                          <option value="small">Small</option>
                          <option value="medium">Medium (Default)</option>
                          <option value="large">Large</option>
                        </select>
                      </label>

                      <label className="field-stack">
                        <span>Card Scale</span>
                        <select
                          value={cardSize}
                          onChange={(e) => setCardSize(e.target.value)}
                        >
                          <option value="compact">Compact</option>
                          <option value="cozy">Cozy (Default)</option>
                          <option value="spacious">Spacious</option>
                        </select>
                      </label>
                    </div>

                    <div className="form-grid">
                      <label className="field-stack">
                        <span>Font Style (Family)</span>
                        <select
                          value={fontFamilyStyle}
                          onChange={(e) => setFontFamilyStyle(e.target.value)}
                        >
                          <option value="sans">Modern Sans (Manrope / Space Grotesk)</option>
                          <option value="clean">Sleek Clean (Inter / Outfit)</option>
                          <option value="rounded">Rounded Friendly (Nunito / Quicksand)</option>
                          <option value="geometric">Geometric Modern (Poppins / Raleway)</option>
                          <option value="humanist">Humanist Neutral (Source Sans 3 / DM Sans)</option>
                          <option value="editorial">Editorial Sharp (Plus Jakarta Sans / Raleway)</option>
                          <option value="serif">Elegant Serif (Lora / Playfair Display)</option>
                          <option value="classic">Classic Serif (Merriweather / Crimson Text)</option>
                          <option value="mono">Tech Mono (Fira Code / Space Mono)</option>
                        </select>
                      </label>

                      <label className="field-stack">
                        <span>Font Weight Modifier</span>
                        <select
                          value={fontWeightStyle}
                          onChange={(e) => setFontWeightStyle(e.target.value)}
                        >
                          <option value="light">Light</option>
                          <option value="regular">Regular (Default)</option>
                          <option value="medium">Medium</option>
                          <option value="bold">Bold</option>
                        </select>
                      </label>
                    </div>

                    {/* Glassmorphism Customization Section */}
                    <div className="settings-glass-section" style={{ marginTop: "18px", borderTop: "1px solid var(--border)", paddingTop: "14px" }}>
                      <span className="card-subtext" style={{ fontSize: "0.8rem", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.05em", display: "block", marginBottom: "8px" }}>Glassmorphism Customization</span>
                      <ToggleSwitch
                        checked={glassyCards}
                        onChange={setGlassyCards}
                        label="Glassy Cards & Panels"
                        subtitle="Apply glass blur and transparency to containers"
                      />
                    </div>

                  </div>

                  {/* Right Column: Customization Presets & Mouse Settings */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>

                    {/* Cursor Style Selector — hidden on mobile via CSS */}
                    <div className="settings-cursor-selector" style={{ borderBottom: "1px solid var(--border)", paddingBottom: "14px" }}>
                      <span className="field-stack"><span>Mouse Cursor Style</span></span>
                      <div className="cursor-style-cards">
                        {/* Default OS Cursor */}
                        <button
                          type="button"
                          className={`cursor-style-card ${(parentCursorStyle === "default" || !parentCursorStyle) ? "active" : ""}`}
                          onClick={() => {
                            if (setParentCursorStyle) setParentCursorStyle("default");
                          }}
                        >
                          <div className="cursor-card-preview cursor-preview-default">
                            <svg width="18" height="22" viewBox="0 0 18 22" fill="none">
                              <path d="M1 1L1 17L5.5 13L8 20L10 19L7.5 12H13L1 1Z" fill="white" stroke="rgba(255,255,255,0.3)" strokeWidth="1"/>
                            </svg>
                          </div>
                          <span className="cursor-card-label">Default</span>
                          <span className="cursor-card-sub">OS Pointer</span>
                        </button>

                        {/* App Cursor */}
                        <button
                          type="button"
                          className={`cursor-style-card ${parentCursorStyle === "app-cursor" ? "active" : ""}`}
                          onClick={() => {
                            if (setParentCursorStyle) setParentCursorStyle("app-cursor");
                          }}
                        >
                          <div className="cursor-card-preview cursor-preview-app">
                            <div className="ccp-app-ring" />
                            <div className="ccp-app-dot" />
                          </div>
                          <span className="cursor-card-label">App</span>
                          <span className="cursor-card-sub">Purple dot + ring</span>
                        </button>

                        {/* Blob Cursor */}
                        <button
                          type="button"
                          className={`cursor-style-card ${parentCursorStyle === "blob-cursor" ? "active" : ""}`}
                          onClick={() => {
                            if (setParentCursorStyle) setParentCursorStyle("blob-cursor");
                          }}
                        >
                          <div className="cursor-card-preview cursor-preview-blob">
                            <div className="ccp-blob-body" />
                            <div className="ccp-blob-dot" />
                          </div>
                          <span className="cursor-card-label">Blob</span>
                          <span className="cursor-card-sub">Morphing fluid</span>
                        </button>
                      </div>
                    </div>


                    <div className="field-stack">
                      <span>Preset Accent Color Palette</span>
                      <div className="preset-palette-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", marginTop: "8px" }}>
                        {COLOR_PRESETS.map((preset) => {
                          const isActive = accentRgbLight === preset.light;
                          return (
                            <button
                              key={preset.name}
                              onClick={() => handleSelectPreset(preset)}
                              className="preset-color-btn"
                              type="button"
                              style={{
                                minHeight: "40px",
                                padding: "6px 12px",
                                fontSize: "0.82rem",
                                border: isActive ? "2px solid var(--accent)" : "1px solid var(--border)",
                                background: `rgba(${preset.light}, 0.1)`,
                                color: `rgb(${preset.light})`,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "6px",
                                borderRadius: "8px"
                              }}
                              title={preset.name}
                            >
                              <span
                                className="preset-color-dot"
                                style={{
                                  width: "12px",
                                  height: "12px",
                                  borderRadius: "50%",
                                  backgroundColor: `rgb(${preset.light})`,
                                  display: "inline-block",
                                  flexShrink: 0
                                }}
                              />
                              <span className="preset-name-text">{preset.name}</span>
                              {isActive && <Check size={12} style={{ flexShrink: 0 }} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* The gauges use both appearance columns below the accent palette. */}
                  <div className="settings-glass-controls settings-glass-controls--full">
                    <SettingsSloshControl
                      displayValue={`${Math.round(glassOpacity * 100)}%`}
                      disabled={!glassyCards}
                      formatValue={(value) => `${Math.round(value * 100)} percent opacity`}
                      label="Glass Panel Opacity"
                      max={0.9}
                      min={0.1}
                      onChange={setGlassOpacity}
                      step={0.05}
                      value={glassOpacity}
                    />

                    <div className="settings-background-image-controls">
                      <div title={!hasSelectedBackgroundImage ? "Select an image background to adjust blur." : undefined}>
                        <SettingsSloshControl
                          displayValue={`${Math.round(backgroundImageBlur)}px`}
                          disabled={!hasSelectedBackgroundImage}
                          formatValue={(value) => `${Math.round(value)} pixels of blur`}
                          label="Background Image Blur"
                          max={BACKGROUND_IMAGE_BLUR_MAX_PX}
                          min={0}
                          onChange={(value) => setBackgroundImageBlur(normalizeBackgroundImageBlurPx(value))}
                          step={1}
                          value={backgroundImageBlur}
                        />
                      </div>
                      {hasSelectedBackgroundImage && (
                        <SettingsSloshControl
                          displayValue={`${Math.round((1 - bgOverlayOpacity) * 100)}%`}
                          formatValue={(value) => `${Math.round(value * 100)} percent brightness`}
                          label="Background Brightness"
                          max={1}
                          min={0.02}
                          onChange={(value) => setBgOverlayOpacity(1 - value)}
                          step={0.02}
                          value={1 - bgOverlayOpacity}
                        />
                      )}
                    </div>
                  </div>
                </div>

                <button
                  onClick={handleSaveAppearance}
                  style={{ alignSelf: "flex-end", display: "flex", alignItems: "center", gap: "8px" }}
                >
                  <Save size={16} /> Save Appearance Settings
                </button>
              </div>
            )}
            {settingsSection === "data-security" && (
              <div className="card settings-card settings-data-security-card">
                {/* Security Credentials */}
                <section className="settings-security-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <h3 ref={settingsTitleRef} tabIndex={-1} style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                      <Shield size={20} className="status-warning" /> Credentials & Security
                    </h3>
                  </div>

                  <label className="field-stack">
                    <span>Email Address</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                    />
                  </label>

                  <div className="form-grid">
                    {showOtpInput ? (
                      <label className="field-stack" style={{ position: "relative" }}>
                        <span>Enter OTP code</span>
                        <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                          <input
                            type="text"
                            value={otp}
                            onChange={(e) => setOtp(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && handleVerifyOtp()}
                            placeholder="e.g. 123456"
                            maxLength={6}
                            disabled={isOtpVerified}
                            style={{
                              width: "100%",
                              boxSizing: "border-box",
                              paddingRight: "40px",
                              borderColor: isOtpVerified ? "var(--success)" : undefined,
                              background: isOtpVerified ? "rgba(34, 197, 94, 0.05)" : undefined
                            }}
                          />
                          {!isOtpVerified && (
                            <button
                              className="otp-arrow-btn"
                              type="button"
                              onClick={handleVerifyOtp}
                              style={{
                                position: "absolute",
                                right: "6px",
                                top: "50%",
                                transform: "translateY(-50%)"
                              }}
                            >
                              <ArrowRight size={16} />
                            </button>
                          )}
                          {isOtpVerified && (
                            <span
                              style={{
                                position: "absolute",
                                right: "12px",
                                color: "var(--success)",
                                fontSize: "0.8rem",
                                fontWeight: 700
                              }}
                            >
                              ✓ Verified
                            </span>
                          )}
                        </div>
                        {!isOtpVerified && (
                          <div style={{ marginTop: "4px", fontSize: "0.78rem" }}>
                            {otpCountdown > 0 ? (
                              <span style={{ color: "var(--text-muted)" }}>
                                OTP expires in <strong style={{ color: "var(--accent)" }}>{formatCountdown(otpCountdown)}</strong>
                              </span>
                            ) : (
                              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                <span style={{ color: "var(--danger)", fontWeight: 600 }}>
                                  {isOtpLimitReached ? "OTP limit reached (5 requests/24 hours limit)." : "OTP has expired."}
                                </span>
                                <button
                                  type="button"
                                  className="secondary-btn"
                                  onClick={handleSendOtp}
                                  disabled={isOtpLimitReached}
                                  style={{
                                    fontSize: "0.76rem",
                                    padding: "4px 8px",
                                    width: "fit-content",
                                    borderRadius: "8px",
                                    height: "26px",
                                    minHeight: "26px",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    opacity: isOtpLimitReached ? 0.4 : 1,
                                    cursor: isOtpLimitReached ? "not-allowed" : "pointer"
                                  }}
                                >
                                  Resend OTP
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </label>
                    ) : (
                      <label className="field-stack">
                        <span>Current Password</span>
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="••••••••"
                          autoComplete="new-password"
                        />
                      </label>
                    )}
                    <label className="field-stack">
                      <span>New Password</span>
                      <input
                        type="password"
                        value={password}
                        disabled={!isCurrentPasswordCorrect && !isOtpVerified}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        style={{ opacity: (isCurrentPasswordCorrect || isOtpVerified) ? 1 : 0.5, cursor: (isCurrentPasswordCorrect || isOtpVerified) ? 'text' : 'not-allowed' }}
                      />
                    </label>
                    <label className="field-stack">
                      <span>Confirm Password</span>
                      <input
                        type="password"
                        value={confirmPassword}
                        disabled={!isCurrentPasswordCorrect && !isOtpVerified}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        style={{ opacity: (isCurrentPasswordCorrect || isOtpVerified) ? 1 : 0.5, cursor: (isCurrentPasswordCorrect || isOtpVerified) ? 'text' : 'not-allowed' }}
                      />
                    </label>
                  </div>

                  <div className="security-action-row">
                    {!showOtpInput && (
                      <button
                        type="button"
                        className="secondary-btn forgot-pw-btn"
                        onClick={handleSendOtp}
                      >
                        Forgot password?
                      </button>
                    )}
                    <button
                      className="update-cred-btn"
                      onClick={handleSaveSecurity}
                      disabled={isButtonDisabled}
                      style={{
                        opacity: isButtonDisabled ? 0.55 : 1,
                        cursor: isButtonDisabled ? "not-allowed" : "pointer"
                      }}
                    >
                      <Save size={14} /> Update Credentials
                    </button>
                  </div>
                </section>
                <SettingsAiModels
                  key={`${userProfile?.id}-${academicProfileDataId}-${aiIntent}`}
                  intent={aiIntent}
                />
                {/* Data Management & Danger Zone */}
                <section className="settings-data-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <header className="settings-data-card-header">
                    <div className="settings-data-card-title-row">
                      <h3 style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                        <Download size={20} className="status-warning" /> Data Management & Danger Zone
                      </h3>
                      <SettingsDataInfo />
                    </div>
                  </header>

                  <div className="form-grid">
                    <div className="field-stack">
                      <span>Export Backup</span>
                      <button
                        onClick={handleExportBackup}
                        style={{ display: "flex", alignItems: "center", gap: "8px", width: "fit-content" }}
                      >
                        <Download size={16} /> Download Backup (.json)
                      </button>
                    </div>

                    <div className="field-stack">
                      <span>Import Backup</span>
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", padding: "8px 16px", border: "1px solid var(--border)", borderRadius: "8px", width: "fit-content", fontSize: "0.9rem" }}>
                        <Upload size={16} /> Upload Backup File
                        <input
                          type="file"
                          accept=".json"
                          onChange={handleImportBackup}
                          style={{ display: "none" }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="settings-data-action-grid">
                    <div className="settings-data-action-row">
                      <div className="settings-data-action-copy">
                        <span>Clear Cache</span>
                        <p className="card-subtext">Remove cached PrepMatrix app files. Your account, subjects, plans, and progress stay untouched.</p>
                      </div>
                      <button
                        className="secondary-btn settings-data-action-btn"
                        disabled={clearingCache}
                        onClick={handleClearCache}
                        type="button"
                      >
                        <RefreshCw aria-hidden="true" className={clearingCache ? "spin" : ""} size={16} />
                        {clearingCache ? "Clearing..." : "Clear Cache"}
                      </button>
                    </div>

                    <div className="settings-data-action-row is-danger">
                      <div className="settings-data-action-copy">
                        <span>Clear Workspace Data</span>
                        <p className="card-subtext">Clear subjects, schedules, progress, bookmarks, goals, and to-do tasks from the active academic profile. Your account and appearance stay intact.</p>
                      </div>
                      <button
                        className="settings-data-action-btn"
                        onClick={() => setConfirmReset(true)}
                        ref={clearDataButtonRef}
                        style={{
                          display: "flex", alignItems: "center", gap: "8px", width: "fit-content",
                          background: "rgba(239, 68, 68, 0.1)", color: "#ef4444",
                          border: "1px solid rgba(239, 68, 68, 0.3)"
                        }}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" size={16} /> Clear Data
                      </button>
                    </div>
                  </div>

                  <div style={{ borderTop: "1px solid rgba(239, 68, 68, 0.24)", paddingTop: "16px" }}>
                    <div className="field-stack" style={{ position: "relative" }}>
                      <span style={{ color: "var(--danger)", fontWeight: 800 }}>Delete Account</span>
                      <p className="card-subtext" style={{ marginBottom: "8px" }}>
                        Permanently remove your account and all PrepMatrix data from the database.
                      </p>
                      <button
                        className="confirm-danger-btn delete-account-trigger-btn"
                        onClick={() => { setConfirmDeleteAccount(true); setShowPasswordStep(false); setDeletePassword(""); setDeletePasswordError(""); setShowDeletePassword(false); }}
                        style={{ display: "flex", alignItems: "center", gap: "8px", width: "fit-content" }}
                        type="button"
                      >
                        <Trash2 size={16} /> Delete Account
                      </button>

                      {/* Step 1: Confirmation popup */}
                      {confirmDeleteAccount && !showPasswordStep && (
                        <div
                          className="delete-confirm-popover"
                          ref={deleteConfirmRef}
                          style={{
                            position: "absolute",
                            bottom: "55px",
                            left: "0",
                            width: "340px",
                            padding: "18px",
                            borderRadius: "12px",
                            zIndex: 10,
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px",
                            animation: "fadeSlideUp 0.2s ease"
                          }}
                        >
                          <div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                            <Trash2 size={18} style={{ color: "#ef4444", marginTop: "2px", flexShrink: 0 }} />
                            <div>
                              <strong style={{ fontSize: "0.95rem", color: "var(--text-strong)", display: "block", marginBottom: "4px" }}>Delete Account?</strong>
                              <p className="card-subtext" style={{ margin: 0, fontSize: "0.82rem", lineHeight: "1.4" }}>
                                This permanently removes all your workspace data, profile, mind maps, and active sessions. This action <strong>cannot be undone</strong>.
                              </p>
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "4px" }}>
                            <button
                              className="secondary-btn"
                              onClick={() => setConfirmDeleteAccount(false)}
                              style={{ padding: "6px 14px", fontSize: "0.82rem" }}
                              type="button"
                            >
                              Cancel
                            </button>
                            <button
                              className="confirm-danger-btn"
                              onClick={() => setShowPasswordStep(true)}
                              style={{
                                padding: "6px 14px", fontSize: "0.82rem",
                                background: "rgba(239, 68, 68, 0.15)", color: "#ef4444",
                                border: "1px solid rgba(239, 68, 68, 0.4)", fontWeight: 600
                              }}
                              type="button"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Step 2: Password verification popup */}
                      {showPasswordStep && (
                        <div
                          className="delete-confirm-popover"
                          ref={deleteConfirmRef}
                          style={{
                            position: "absolute",
                            bottom: "55px",
                            left: "0",
                            width: "340px",
                            padding: "18px",
                            borderRadius: "12px",
                            zIndex: 10,
                            display: "flex",
                            flexDirection: "column",
                            gap: "14px",
                            animation: "fadeSlideUp 0.2s ease"
                          }}
                        >
                          <div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                            <Lock size={18} style={{ color: "#ef4444", marginTop: "2px", flexShrink: 0 }} />
                            <div>
                              <strong style={{ fontSize: "0.95rem", color: "var(--text-strong)", display: "block", marginBottom: "4px" }}>Confirm Your Password</strong>
                              <p className="card-subtext" style={{ margin: 0, fontSize: "0.82rem", lineHeight: "1.4" }}>
                                Enter your login password to permanently delete your account.
                              </p>
                            </div>
                          </div>

                          <div style={{ position: "relative" }}>
                            <input
                              autoFocus
                              type={showDeletePassword ? "text" : "password"}
                              className="text-input"
                              value={deletePassword}
                              onChange={(e) => { setDeletePassword(e.target.value); setDeletePasswordError(""); }}
                              onKeyDown={(e) => e.key === "Enter" && handleDeleteAccount()}
                              placeholder="Enter your password..."
                              style={{
                                width: "100%",
                                boxSizing: "border-box",
                                paddingRight: "38px",
                                border: deletePasswordError ? "1px solid #ef4444" : undefined
                              }}
                            />
                            <button
                              type="button"
                              className="eye-toggle-btn"
                              onClick={() => setShowDeletePassword(!showDeletePassword)}
                              tabIndex={-1}
                            >
                              {showDeletePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>

                          {deletePasswordError && (
                            <p style={{ margin: 0, fontSize: "0.78rem", color: "#ef4444", lineHeight: "1.3" }}>
                              {deletePasswordError}
                            </p>
                          )}

                          <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                            <button
                              className="secondary-btn"
                              disabled={deletingAccount}
                              onClick={() => { setShowPasswordStep(false); setConfirmDeleteAccount(false); setDeletePassword(""); setDeletePasswordError(""); setShowDeletePassword(false); }}
                              style={{ padding: "6px 14px", fontSize: "0.82rem" }}
                              type="button"
                            >
                              Cancel
                            </button>
                            <button
                              className="confirm-danger-btn"
                              disabled={deletingAccount || !deletePassword.trim()}
                              onClick={handleDeleteAccount}
                              style={{
                                padding: "6px 14px", fontSize: "0.82rem",
                                background: deletePassword.trim() ? "rgba(239, 68, 68, 0.2)" : "rgba(239, 68, 68, 0.08)",
                                color: deletePassword.trim() ? "#ef4444" : "rgba(239, 68, 68, 0.4)",
                                border: "1px solid rgba(239, 68, 68, 0.4)", fontWeight: 600,
                                transition: "all 0.2s ease"
                              }}
                              type="button"
                            >
                              {deletingAccount ? "Deleting..." : "Confirm Delete"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      <SettingsClearDataDialog
        busy={clearingWorkspaceData}
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleResetWorkspace}
        open={confirmReset}
        returnFocusRef={clearDataButtonRef}
      />

      <SettingsAcademicChangeDialog
        actionLabel="Save anyway"
        busy={savingProfile}
        busyLabel="Saving..."
        changes={pendingAcademicAction?.changes || []}
        description={`This creates ${availableProfileLabel} and keeps ${activeProfileDisplayName || "your current profile"}. You can visit either profile afterward.`}
        dialogId="settings-academic-confirm"
        fallbackFocusRef={profileSaveButtonRef}
        nextLabel={availableProfileLabel}
        onCancel={handleCancelAcademicAction}
        onConfirm={handleConfirmAcademicAction}
        open={academicActionDialogOpen}
        returnFocusRef={profileSaveButtonRef}
        title={`Create ${availableProfileLabel}?`}
      />

    </section>
  );
}

export default SettingsPage;
