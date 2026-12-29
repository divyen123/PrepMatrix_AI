import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

export function workspaceParent(pathname, search = "", state = null) {
  const path = String(pathname || "").replace(/\/+$/u, "");
  if (["/planner/schedule", "/planner/worktree", "/planner/recall"].includes(path)) return "/planner";
  if (["/nearby/spots", "/nearby/circles"].includes(path)) return "/nearby";
  if (["/settings/profile", "/settings/profiles"].includes(path)) return "/settings";
  if (path === "/learn/code-matrix") {
    if (new URLSearchParams(search).get("panel") === "insights") return "/learn/code-matrix";
    return state?.placementCodeMatrix ? "" : "/learn";
  }
  if (path === "/exam/about") return "/exam";
  if (path === "/exam" && ["attend", "paper", "coach", "results"].includes(new URLSearchParams(search).get("section"))) return "/exam";
  if (path === "/quiz") {
    const params = new URLSearchParams(search);
    if (params.has("battle") || params.has("join") || ["solo", "battles"].includes(params.get("tab"))
      || (params.get("tab") !== "hub" && params.has("subject"))) return "/quiz?tab=hub";
  }
  return "";
}

export function useWorkspaceHistory(enabled) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const previousRef = useRef(null);
  const handledRef = useRef("");

  useEffect(() => {
    if (!enabled) {
      previousRef.current = null;
      return;
    }
    if (handledRef.current === location.key) return;
    handledRef.current = location.key;
    const previous = previousRef.current;
    previousRef.current = location;
    const parent = workspaceParent(location.pathname, location.search, location.state);
    if (!parent || location.state?.workspaceParent === parent || (previous && navigationType === "POP")) return;
    const destination = `${location.pathname}${location.search}${location.hash}`;
    const state = { ...location.state, workspaceParent: parent };
    const fromParent = previous && (previous.pathname === parent
      || (parent === "/quiz?tab=hub" && previous.pathname === "/quiz" && !workspaceParent(previous.pathname, previous.search)));
    if (fromParent) {
      navigate(destination, { replace: true, state });
    } else {
      void (async () => {
        if (parent === "/learn/code-matrix") {
          await navigate("/learn", { replace: true });
          await navigate(parent, { state: { workspaceParent: "/learn" } });
          await navigate(destination, { state });
          return;
        }
        await navigate(parent, { replace: true });
        await navigate(destination, { state });
      })();
    }
  }, [enabled, location, navigate, navigationType]);
}

export function useWorkspaceBack(parent) {
  const location = useLocation();
  const navigate = useNavigate();
  return useCallback(() => {
    if (location.state?.workspaceParent === parent) navigate(-1);
    else navigate(parent, { replace: true });
  }, [location.state, navigate, parent]);
}
