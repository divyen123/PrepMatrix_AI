import { Link } from "react-router-dom";
import { useWorkspaceBack } from "../hooks/useWorkspaceHistory";

export default function WorkspaceBackLink({ to, ...props }) {
  const goBack = useWorkspaceBack(to);
  return <Link {...props} to={to} replace onClick={(event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goBack();
  }} />;
}
