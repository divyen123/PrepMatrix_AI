import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ScanHeart, X } from "lucide-react";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock";
import "./AnatomyLab.css";

const MedicalExplorers = lazy(() => import("./MedicalExplorers"));

function AnatomyDialog({ close }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    const unlock = acquireDocumentScrollLock();
    element.showModal();
    return () => {
      element.close();
      unlock();
    };
  }, []);

  return createPortal(
    <dialog className="anatomy-dialog" ref={dialog} aria-label="Human anatomy lab"
      aria-modal="true" role="dialog" onCancel={close}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <Suspense fallback={<div className="atlas-loading" role="status">
        Opening anatomy lab…
        <button type="button" className="atlas-btn" aria-label="Close anatomy lab" onClick={close}><X /></button>
      </div>}>
        <MedicalExplorers onClose={close}/>
      </Suspense>
    </dialog>, document.body,
  );
}

export default function AnatomyLabButton() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="anatomy-launch" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <ScanHeart aria-hidden="true" size={17}/> 3D anatomy lab
    </button>
    {open && <AnatomyDialog close={() => setOpen(false)}/>}
  </>;
}
