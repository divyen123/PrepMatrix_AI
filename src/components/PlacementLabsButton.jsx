import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Box, X } from "lucide-react";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import "./PlacementLabs.css";

const PlacementLabs = lazy(() => import("./PlacementLabs"));

function LabsDialog({ onClose, academicProfileDataId }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const unlock = acquireDocumentScrollLock();
    dialog.showModal();
    return () => {
      dialog.close();
      unlock();
    };
  }, []);

  return createPortal(
    <dialog className="placement-labs" aria-label="Interactive labs" aria-modal="true" role="dialog"
      ref={ref} onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <Suspense fallback={<div className="pl-loading" role="status">Opening interactive labs…
        <button type="button" aria-label="Close labs" onClick={onClose}><X size={18} /></button>
      </div>}>
        <PlacementLabs key={academicProfileDataId} onClose={onClose} academicProfileDataId={academicProfileDataId} />
      </Suspense>
    </dialog>, document.body,
  );
}

export default function PlacementLabsButton({ compact = false, academicProfileDataId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={compact ? "learning-career-labs" : "placement-library-new placement-labs-launch"}
        aria-label="Interactive labs" aria-haspopup="dialog" title="Interactive labs" onClick={() => setOpen(true)}>
        <Box size={18} aria-hidden="true" />{!compact && "Interactive labs"}
      </button>
      {open && <LabsDialog onClose={() => setOpen(false)} academicProfileDataId={academicProfileDataId} />}
    </>
  );
}
