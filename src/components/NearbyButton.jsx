import { MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import "./NearbyButton.css";

export default function NearbyButton() {
  return (
    <Link
      to="/nearby"
      className="nearby-entry-button"
      title="Find nearby study spots and revision circles"
    >
      <MapPin size={15} aria-hidden="true" />
      <span>Nearby</span>
    </Link>
  );
}
