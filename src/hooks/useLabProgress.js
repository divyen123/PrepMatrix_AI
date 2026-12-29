import { useCallback, useEffect, useRef, useState } from "react";
import api from "../utils/apiClient.js";
import { awardLab, mergeLabProgress, readLabProgress, saveLabProgress } from "../utils/labProgress.js";

const path = "/api/labs/progress";
const same = (a, b) => JSON.stringify(mergeLabProgress(a)) === JSON.stringify(mergeLabProgress(b));

// The owning dialog is keyed by profile. In-flight writes can finish after
// close, but a late reply cannot repopulate a deleted profile's browser cache.
export default function useLabProgress(profile) {
  const [progress, setProgress] = useState(() => readLabProgress(profile));
  const [status, setStatus] = useState(profile ? "syncing" : "session");
  const current = useRef(progress);
  const requests = useRef({ mounted: false, sequence: 0, pending: false });

  const sync = useCallback(async function synchronize(write = false) {
    const request = requests.current;
    if (!profile || !request.mounted) return;
    if (!write && request.pending) return;
    request.pending = true;
    const sequence = ++request.sequence;
    const options = { academicProfileId: profile, cache: "no-store" };
    if (write) setStatus("syncing");
    try {
      const response = write
        ? await api.put(path, { progress: current.current }, { ...options, keepalive: true })
        : await api.get(path, options);
      if (!request.mounted || sequence !== request.sequence) return;
      if (!response?.progress?.records || response.academicProfileId !== profile) throw new Error("Profile sync unavailable");
      const local = mergeLabProgress(current.current, readLabProgress(profile), response.day);
      const merged = mergeLabProgress(local, response.progress, response.day);
      if (!same(merged, current.current)) {
        current.current = merged;
        setProgress(merged);
      }
      saveLabProgress(profile, merged);
      if (!same(merged, response.progress)) {
        if (!write) return synchronize(true);
        throw new Error("Progress was not confirmed");
      }
      setStatus("synced");
    } catch {
      if (request.mounted && sequence === request.sequence) {
        setStatus(saveLabProgress(profile, current.current) ? "offline" : "session");
      }
    } finally {
      if (sequence === request.sequence) request.pending = false;
    }
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    const request = requests.current;
    request.mounted = true;
    const refresh = () => { if (!document.hidden) sync(); };
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 45000);
    return () => {
      request.mounted = false;
      ++request.sequence;
      request.pending = false;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [profile, sync]);

  function record(result, calendar) {
    const next = awardLab(mergeLabProgress(current.current, readLabProgress(profile)), result, calendar);
    current.current = next;
    setProgress(next);
    saveLabProgress(profile, next);
    sync(true);
  }
  return { progress, status, record, retry: () => sync() };
}
