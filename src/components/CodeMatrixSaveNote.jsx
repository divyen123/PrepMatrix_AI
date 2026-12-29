import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LoaderCircle, NotebookPen } from "lucide-react";
import api from "../utils/apiClient";
import { toast } from "../utils/toast";

export default function CodeMatrixSaveNote({ academicProfileId, language, code, webFiles }) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving || !code.trim()) return;
    setSaving(true);
    try {
      const { noteId } = await api.post("/api/notes/code-matrix", {
        requestId: crypto.randomUUID(), language, code, webFiles,
      }, { academicProfileId });
      if (!noteId) throw new Error("Could not confirm the save. Try again.");
      toast.success("Code saved to Notes", {
        actionLabel: "Open",
        onAction: () => navigate(`/notes?note=${encodeURIComponent(noteId)}`),
      });
    } catch (error) {
      toast.error(error.message || "Could not save code to Notes. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <button type="button" className="cmx-save-note" aria-label="Save to Notes"
      title={webFiles ? "Save all three web files to Notes" : "Save to Notes"}
      disabled={saving || !code.trim()} aria-busy={saving} onClick={save}>
      {saving ? <LoaderCircle className="cmx-spin" size={15} /> : <NotebookPen size={15} />}
      <span>Save to Notes</span>
    </button>
  );
}
