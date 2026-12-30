import { Box, Crosshair, Shapes } from "lucide-react";

export default function LabViewTools({ world, setWorld, reset, flat }) {
  if (flat) return null;
  return <div className="lab-tools">
    {setWorld && <div role="group" aria-label="Model style">
      <button type="button" className="pl-btn" aria-pressed={world} onClick={() => setWorld(true)}><Box size={14}/>World</button>
      <button type="button" className="pl-btn" aria-pressed={!world} onClick={() => setWorld(false)}><Shapes size={14}/>Concept</button>
    </div>}
    {reset && <button type="button" className="pl-btn pl-quiet" onClick={reset} aria-label="Reset camera" title="Reset camera"><Crosshair size={17}/></button>}
  </div>;
}
