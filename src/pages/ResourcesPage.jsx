import NearbyButton from "../components/NearbyButton";
import ResourcesHub from "../components/ResourcesHub";

import "./ResourcesPage.css";

function ResourcesPage({
  academicProfile = {},
  academicLevel,
  academicTrack,
  subjects = [],
  schedule,
  completed,
  materialBookmarks,
  onClearBookmarks,
  onSaveBookmark,
  onRemoveBookmark,
}) {
  return (
    <section className="page-stack resources-page">
      <div className="section-intro resources-page-heading">
        {subjects.length > 0 && <h2>Suggested learning materials by subject</h2>}
        <NearbyButton />
      </div>

      <ResourcesHub
        academicProfile={academicProfile}
        academicLevel={academicLevel}
        academicTrack={academicTrack}
        completed={completed}
        materialBookmarks={materialBookmarks}
        onClearBookmarks={onClearBookmarks}
        onRemoveBookmark={onRemoveBookmark}
        onSaveBookmark={onSaveBookmark}
        schedule={schedule}
        subjects={subjects}
      />
    </section>
  );
}

export default ResourcesPage;

