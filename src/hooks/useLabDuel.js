import { useCallback, useEffect, useRef, useState } from "react";
import api from "../utils/apiClient.js";

const base = "/api/labs/duels";

export default function useLabDuel(profile, setRoomTopic) {
  const [room, setRoom] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [disconnected, setDisconnected] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState(0);
  const current = useRef(null);
  const requests = useRef({ sequence: 0, pending: "" });

  // A move supersedes an in-flight poll. After an uncertain write we read
  // the authoritative board again before allowing another command.
  const send = useCallback(async (body, lobby = false) => {
    const request = requests.current;
    if (!profile || request.pending === "write" || (request.pending && !body && !lobby)) return;
    const code = !lobby && !body?.kind && current.current?.code;
    const url = code ? base + "/" + code : base;
    const sequence = ++request.sequence;
    const options = { academicProfileId: profile, cache: "no-store", timeoutMs: 10000 };
    request.pending = body ? "write" : "read";
    if (body || lobby) {
      setBusy(true);
      setProblem("");
    }
    try {
      const data = body ? await api.post(url, body, options) : await api.get(url, options);
      if (sequence !== request.sequence) return;
      if (!Number.isFinite(data?.serverTime) || !Object.hasOwn(data, "room")) throw new Error("Unavailable");
      const next = data.room;
      const time = Date.now();
      if (next && next.phase !== "finished") {
        setOffset(data.serverTime - time);
        setClock(time);
      }
      setDisconnected(false);
      setAccessError("");
      setLoaded(true);
      if (data.recent) setRecent(data.recent);
      // Unlocking the board after the countdown doesn't change its version.
      const previous = current.current;
      if (previous?.code === next?.code && previous?.version === next?.version && previous?.seed === next?.seed) return;
      if (next?.actions && previous?.code === next.code && previous?.turn === next.turn) next.actions = previous.actions;
      current.current = next;
      setRoom(next);
      setRoomTopic(next?.subject || "");
      setProblem("");
    } catch (error) {
      if (sequence !== request.sequence) return;
      if (error.code === "LAB_ROOM_MISSING" && code) {
        current.current = null;
        setRoom(null);
        setRoomTopic("");
      }
      if (error.status >= 400 && error.status < 500) {
        const denied = error.status === 401 || error.status === 403 || error.code === "ACADEMIC_PROFILE_CONTEXT_CHANGED";
        setAccessError(denied ? error.message : "");
        setProblem(denied ? "" : error.message);
        setDisconnected(false);
      } else {
        setProblem("");
        setDisconnected(true);
      }
    } finally {
      if (sequence === request.sequence) {
        request.pending = "";
        setBusy(false);
      }
    }
  }, [profile, setRoomTopic]);

  const phase = room?.phase;
  useEffect(() => {
    if (!profile) return;
    const request = requests.current;
    function refresh() {
      if (!document.hidden && current.current?.phase !== "finished") send();
    }
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ++request.sequence;
      request.pending = "";
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [profile, send]);

  useEffect(() => {
    if (!profile || accessError || phase === "finished") return;
    const timer = setInterval(() => {
      if (!document.hidden) send();
    }, disconnected ? 5000 : !phase ? 15000 : phase === "waiting" ? 1800 : 1250);
    return () => clearInterval(timer);
  }, [profile, phase, disconnected, accessError, send]);

  const until = phase === "playing" && !room.seed ? room.start : null;
  useEffect(() => {
    if (!phase || phase === "finished") return;
    const timer = setInterval(() => { if (!document.hidden) setClock(Date.now()); }, 250);
    const unlock = until && setTimeout(() => { if (!document.hidden) send(); }, Math.max(0, until - Date.now() - offset));
    return () => {
      clearInterval(timer);
      clearTimeout(unlock);
    };
  }, [phase, until, offset, send]);

  return { room, recent, loaded, busy, problem: accessError || problem, disconnected, accessDenied: !!accessError, send, now: clock + offset };
}
