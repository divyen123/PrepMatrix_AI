import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import CodeMatrixSetupReturn from "../components/CodeMatrixSetupReturn";
import { getCodeMatrixSetupSteps } from "../utils/codeMatrixProfile.js";
import AddSubject from "../components/AddSubject";
import SubjectList from "../components/SubjectList";
import SubjectSnapshotDialog from "../components/SubjectSnapshotDialog";
import {
  isSchoolAcademicLevel,
  normalizeAcademicProfile,
} from "../utils/academicProfile";
import "./SubjectsPage.css";

function SubjectsPage({
  academicProfileDataId,
  academicLevel,
  academicTrack,
  completed = [],
  hasActiveSchedule = false,
  kidsMode = false,
  schedule = [],
  setSubjects,
  subjects,
  userProfile,
}) {
  const location = useLocation();
  const addSubjectRef = useRef(null);
  const subjectLibraryRef = useRef(null);
  const [activeSnapshot, setActiveSnapshot] = useState(null);
  const hasSubjects = subjects.length > 0;
  useEffect(() => {
    if (location.hash !== "#add-subject") return;
    const frame = requestAnimationFrame(() => {
      addSubjectRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      addSubjectRef.current?.querySelector("input")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.hash]);
  const totalChapters = subjects.reduce(
    (sum, subject) => sum + (Number(subject?.chapters) || 0),
    0,
  );
  const hardSubjects = subjects.filter((subject) => subject.difficulty === "hard").length;
  const academicProfile = normalizeAcademicProfile({ ...userProfile, academicLevel, academicTrack });
  const isSchoolLearner = isSchoolAcademicLevel(academicProfile.academicLevel);
  const qualification = isSchoolLearner
    ? academicProfile.grade || academicProfile.academicLevel
    : academicProfile.degree || academicProfile.academicLevel;
  const snapshotMetrics = [
    {
      desktopLabel: "Total subjects",
      id: "subjects",
      mobileLabel: "Subjects",
      value: subjects.length,
    },
    {
      desktopLabel: "Total chapters",
      id: "chapters",
      mobileLabel: "Chapters",
      value: totalChapters,
    },
    {
      desktopLabel: "Hard subjects",
      id: "hard",
      mobileLabel: "Hard",
      value: hardSubjects,
    },
  ];

  const handleSnapshotPrimaryAction = (target) => {
    const targetRef = target === "add-subject" ? addSubjectRef : subjectLibraryRef;
    setActiveSnapshot(null);

    window.requestAnimationFrame(() => {
      const targetElement = targetRef.current;
      if (!targetElement) return;

      targetElement.scrollIntoView({ behavior: "smooth", block: "start" });
      const focusTarget = target === "add-subject"
        ? targetElement.querySelector("input")
        : targetElement.querySelector(".subject-card-open, button");
      focusTarget?.focus({ preventScroll: true });
    });
  };

  return (
    <section className="page-stack subjects-page">
      <CodeMatrixSetupReturn step="subjects" complete={getCodeMatrixSetupSteps({ subjects })[0].complete} subjectName={subjects.at(-1)?.name || ""} />
      <div className="section-intro subjects-page-intro">
        <div>
          <h2>Build your study portfolio</h2>
        </div>
        <Link
          aria-label="Manage academic profile in Settings"
          className="academic-manage-btn"
          state={{ highlightProfileInstitution: true }}
          to="/settings"
        >
          Manage
        </Link>
      </div>

      <div className={`page-two-column subjects-page-grid${hasSubjects ? " has-subjects" : " is-empty"}`}>
        <section className="class-profile-card">
          <div className="academic-profile-summary" aria-live="polite">
            <div><span>Stage</span><strong>{academicProfile.academicLevel}</strong></div>
            <div><span>Class / qualification</span><strong>{qualification}</strong></div>
            <div><span>Curriculum / field</span><strong>{academicProfile.academicTrack}</strong></div>
          </div>
        </section>

        <div className="subject-page-anchor subjects-add-subject" ref={addSubjectRef}>
          <AddSubject subjects={subjects} setSubjects={setSubjects} />
        </div>

        {hasSubjects && (
          <div className="page-stack subjects-side-panel">
            <article className="card route-highlight-card subject-overview-card">
              <span className="section-tag">Overview</span>
              <h3>Subject load snapshot</h3>
              <ul className="metric-list">
                {snapshotMetrics.map((metric) => (
                  <li className="subject-snapshot-metric" key={metric.id}>
                    <button
                      aria-expanded={activeSnapshot === metric.id}
                      aria-haspopup="dialog"
                      aria-label={`${metric.desktopLabel}: ${metric.value}. Open details`}
                      className="subject-snapshot-trigger"
                      onClick={() => setActiveSnapshot(metric.id)}
                      type="button"
                    >
                      <strong>{metric.value}</strong>
                      <span className="desktop-only-text">{metric.desktopLabel}</span>
                      <span className="mobile-only-text">{metric.mobileLabel}</span>
                      <span className="subject-snapshot-open-cue" aria-hidden="true">
                        <ChevronRight size={16} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        )}

        {hasSubjects && (
          <div className="subject-page-anchor subjects-library" ref={subjectLibraryRef}>
            <SubjectList
              academicProfileDataId={academicProfileDataId}
              academicProfile={academicProfile}
              completed={completed}
              hasActiveSchedule={hasActiveSchedule}
              kidsMode={kidsMode}
              schedule={schedule}
              setSubjects={setSubjects}
              subjects={subjects}
              userProfile={userProfile}
            />
          </div>
        )}
      </div>

      {hasSubjects && activeSnapshot && (
        <SubjectSnapshotDialog
          activeSnapshot={activeSnapshot}
          onClose={() => setActiveSnapshot(null)}
          onPrimaryAction={handleSnapshotPrimaryAction}
          subjects={subjects}
        />
      )}
    </section>
  );
}

export default SubjectsPage;

