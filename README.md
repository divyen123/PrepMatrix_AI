# PrepMatrix AI

PrepMatrix AI is a modern, premium, and feature-rich study planning and cognitive learning companion. It brings together exam-date-driven planning, dynamic task rebalancing, profile-aware AI assistance, hands-free browser voice controls, secure assessments, and deep study telemetry to help students organize academic tracks, assess progress, and prepare with confidence.

Live Frontend: [https://prep-matrix-ai.vercel.app](https://prep-matrix-ai.vercel.app)  
Live Backend: [https://prepmatrix-ai.onrender.com](https://prepmatrix-ai.onrender.com)

## Render deployment

The backend is a Render Node web service. The root `render.yaml` defines deployment from `main`, automatic deploys on commits, the build and start commands, and `/api/health`. The health response includes the deployed Render Git commit. The **Verify Render deployment** GitHub Actions workflow checks that each pushed commit becomes live.

For an existing service, apply the configuration once in Render. In the service's **Settings**, confirm the linked GitHub repository is `divyen123/PrepMatrix_AI`, the branch is `main`, and **Auto-Deploy** is set to **On Commit**. Use `npm ci --include=dev && npm run build` as the build command and `npm run server` as the start command. Set the health check path to `/api/health` and keep the existing environment variables, especially `MONGODB_URI` and `FRONTEND_URL`. If using a Blueprint, review the existing service name and settings before syncing `render.yaml` to avoid creating a second service.

If GitHub's Render integration cannot trigger deploys, the verification workflow can also trigger them using the `RENDER_DEPLOY_HOOK_URL` GitHub Actions repository secret. Copy the existing service's **Settings → Deploy Hook** URL into that secret. Keep the URL private. Disable native auto-deploys when using this hook to avoid duplicate builds, and avoid syncing the Blueprint's auto-deploy setting in that mode. The hook deploys the latest linked branch. The workflow reports failure if the expected commit does not become live.

---

## 📅 Features

* **📅 Smart Planner & Scheduler:** Builds exam-date-driven study schedules, distributes chapters by subject difficulty, supports multiple planning strategies, rebalances active plans, and recovers missed-task backlogs.
* **🎓 Academic Profile & Subject Library:** Personalizes the workspace by class or degree, curriculum or board, academic track, department or specialization, subjects, chapter counts, and difficulty.
* **🎯 Goals, Reminders & To-Dos:** Manages dated goals, timed reminders, daily tasks, study targets, review targets, snoozing, and supported browser push notifications.
* **🤖 AI Study Assistant:** Provides learner- and planner-aware explanations, study guidance, topic breakdowns, and contextual answers through authenticated chat.
* **📎 Attachment-Aware AI Chat & History:** Accepts validated image and PDF context, extracts PDF text, and stores conversations that users can load, rename, clear, or delete.
* **Start Learning Notebooks:** Uses Groq to build revision notes, questions, and concept maps, with a one-time, account-scoped privacy disclosure before material is sent. Optional Gemini support includes native PDF processing.
* **CodeMatrix:** A compiler workspace in Start Learning for coding subjects and relevant academic profiles, with separate language drafts, program input, output, error locations, Python traces, SQL tables, and web previews. Optional account setup links to Subjects, notebook preparation, and Planner.
* **📊 Telemetry & Analytics:** Visualizes completion, task distribution, subject progress, topic timelines, focus areas, weekly patterns, and completion-based readiness.
* **🏆 Gamification & Readiness:** Converts planner activity into XP, levels, badges, momentum feedback, streak indicators, readiness bands, and recovery guidance.
* **🎙️ Voice-Command Assistant:** Uses browser speech recognition and synthesis for navigation, scrolling, study questions, spoken replies, and voice-captured doubts.
* **🧠 Interactive Quizzes:** Generates learner-profile-aware 5- or 10-question topic quizzes with scoring, answer explanations, saved history, and PDF attempt export.
* **📝 Interactive Study Notes:** Captures searchable doubts and revision notes, tracks open or resolved status, and turns saved notes into planner tasks.
* **🔎 Contextual Study Materials:** Creates chapter-aware Google and YouTube search pathways for concepts, notes, practice, and revision, with bookmark support; links are contextual suggestions, not curated or independently verified resources.
* **🛡️ Secure Exam Workspace:** Unlocks at 80% planner completion and provides 40-MCQ, 60-minute exams with answer autosave, fullscreen and tab-visibility violation handling, delayed 72-hour results, and eligible achievement certificates.
* **📄 AI Question Papers & Offline Timer:** Generates saved, mark-allocated question papers and answer keys for PDF export, alongside a persistent browser-local focus and offline-paper timer.
* **Answer Coach:** From Exam → Generate Question Paper, review clearly numbered handwritten answer photos or PDFs against a saved paper's marking scheme. It saves provisional step marks, first-error feedback, a short "Why was I wrong?" diagnosis, targeted practice, and later rechecks; weak topics can be added to the planner. Unreadable or unmatched answers are not scored. Reviews cost 8 AI credits by default (`AI_CREDIT_COST_ANSWER_COACH` can change the cost), and uploaded files are not retained in the review history.
* **🌳 Worktree Mind Maps:** Builds saved visual study trees with parent-child links, layout presets, fullscreen controls, editing, and PDF export.
* **🎨 Appearance & Data Controls:** Customizes backgrounds, brightness, accents, typography, card density, glass opacity, cursor, sounds, wake mode, and notifications, with JSON backup/import and destructive data controls.
* **📑 Reports & Exports:** Produces timetable, quiz-attempt, planner-report, question-paper, answer-key, exam-result, certificate, and mind-map PDFs, plus JSON workspace backup and restore.

---

## 🛠️ Tech Stack

| Layer | Technology | Role / Description |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router 7, Lucide React, Recharts, CSS | Responsive single-page application with glassmorphism styling, routed workspaces, analytics, and browser integrations. |
| **Backend** | Node.js, Express 5 | Provides authenticated REST APIs, study-workspace synchronization, notification delivery, attachment processing, and exam orchestration. |
| **Database** | MongoDB Atlas, MongoDB Node.js Driver | Stores users, sessions, workspaces, notes, quizzes, chats, mind maps, exams, results, and generated papers. |
| **AI Inference** | Groq Cloud, optional Google Gemini, configurable models, Web Speech API | Uses Groq for AI features by default and browser-native speech recognition and synthesis. |

---

## 🏗️ Architecture

PrepMatrix AI is designed around a modern decoupled client-server architecture:

```mermaid
graph TD
    A[Vite/React Client] -->|Secure HTTP Requests| B[Node.js / Express 5 API Server]
    B -->|Database Driver Queries| C[MongoDB Atlas Cloud Database]
    B -->|Optional native PDF support| D[Google Gemini]
    B -->|Chat, vision, and Start Learning| E[Groq Cloud AI Models]
```

* **Client Layer:** Built with React and Vite as a single-page application. It manages interactive study workflows and communicates through a centralized credential-aware API client.
* **Server Layer:** An Express API server handles authentication, workspace persistence, scheduling operations, notifications, attachments, AI requests, and secure assessment rules.
* **Database & Storage:** MongoDB Atlas is the document store for user-scoped academic, planning, chat, quiz, mind-map, exam, and paper data.
* **AI Integrations:** Start Learning uses Groq for text and OCR. When app Gemini is enabled, it takes priority for automatic notebook generation with Groq as the fallback. Students can choose a preferred model or connect their own provider in Settings.

---

## ✨ Key Highlights

* **Dynamic Workload Rebalancing:** Redistributes study work when plans change and recovers missed tasks while preserving an undo path.
* **Premium Glassmorphism Design:** Delivers responsive workspaces, rich appearance controls, fluid interactions, and focused desktop and mobile layouts.
* **Integrated AI Operations:** Connects profile-aware chat, privacy-gated native PDF learning notebooks, quiz generation, exams, question papers, and browser voice features through configurable services.
* **Data Integrity & Backups:** Persists user-scoped study data and provides JSON export, import, workspace reset, and password-confirmed account deletion controls.


## Using the study tools

* **Dashboard → Continue learning** opens the latest unfinished notebook topic, solo quiz, or CodeMatrix draft on this device. Use the arrows to choose another activity. A quiz opens at the first unanswered question, or at Submit if all answers are filled in.
* **Subjects → Syllabus** expands each chapter into topics. Add or move focus topics and check off what you can explain. The tree distinguishes self-checks from notebook completion and assessed mastery. A self-check leaves planner and assessment results unchanged.
* **Start Learning → Notebook → Teach-back** lets you speak or type an explanation. Speech uses the browser's recognition service. Check the transcript before choosing **Review explanation**. The selected AI provider receives the text, topic reference and academic context to identify strengths, gaps and a follow-up question. Each review costs one app credit by default, configurable with `AI_CREDIT_COST_TEACH_BACK`.
* **AI Chat** has a branch icon beside Copy on saved messages. A branch saves a separate conversation through that message. Use **Original chat** to return, or select a branch from the original. Deleting one conversation leaves the other copies intact.
* **Exam → Generated question papers** opens a preview when you select a paper title. Navigate in groups of five questions, zoom, highlight questions and add notes. Timed practice keeps running when you close the viewer unless paused. Notes, highlights and typed answers stay on this device and do not appear in the exported paper.
* **To-do → Focus queue** accepts dragged tasks or the queue button beside an open task. Reorder tasks with the arrows or by dragging, then select **Start focus**. Completing each step checks off its original to-do. The queue is saved on this device for the active academic profile.
* **CodeMatrix → Compare** compares two of the last eight runs in the current workspace session. Review source changes, output and practice tests side by side. Closing the workspace clears the comparison history.
* **Resume Builder → Recruiter review** highlights sections as you edit. Local writing rules suggest improvements. Edit the proposed wording and replace any bracketed prompts with accurate details before applying the change.

## AI models and personal API keys

**Settings → Data & Security → AI Models & API Keys** defaults to **PrepMatrix AI → Automatic**. The catalog lists each configured model and its roles, including fallback models. A preferred model takes priority on compatible tasks. Image extraction, independent review and code review can require different models.

**My API Key** connects one provider per account, shared across academic profiles. Verification requests the provider's model list. Saving a new key verifies it again. Personal requests use the provider's limits and billing, even after the monthly PrepMatrix allowance is exhausted. They never retry with a PrepMatrix key. Switching back preserves the encrypted credential until the student removes it. Removing an active key restores PrepMatrix AI. The provider may charge for retries or multiple steps within a task.

To enable personal keys, generate a 32-byte encryption secret once and set `AI_KEY_ENCRYPTION_SECRET` on the **backend only**. For example, run the following in a private shell and store the result in your secret manager.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Use HTTPS and exclude request bodies and authorization headers from logs. Keep the same secret on all server instances and across restarts. Losing or replacing it makes existing keys unreadable. Students can reconnect their keys or select PrepMatrix AI. Without a valid secret, personal keys are disabled. The server stores keys using AES-256-GCM bound to the account and provider. Settings responses show only the last four characters.

Personal keys require a student aged 18 or older with an age recorded in **Profile & Information**. Early years and grades 1–3 profiles cannot use personal keys. Review the [Groq Services Agreement](https://console.groq.com/docs/legal/services-agreement) before enabling them.

**Google Gemini is disabled by default.** Its provider and models stay visible in Settings. While paused, saved app Gemini choices use Automatic without overwriting the preference. Saved personal Gemini keys stay encrypted and cannot make requests. The student can replace or remove the key or explicitly switch to PrepMatrix AI.

Keep both Gemini flags off on deployments likely to be accessed by minors. Review the [Gemini API terms](https://ai.google.dev/gemini-api/terms) before enabling either integration. On eligible deployments, set `AI_APP_GEMINI_ENABLED=true` and configure `GEMINI_API_KEY` for app models, or set `AI_PERSONAL_GEMINI_ENABLED=true` for personal keys. These settings are independent. Restart the backend after changes.

## CodeMatrix configuration

Open **Start Learning → CodeMatrix** (`/learn/code-matrix`). Computing degrees, departments, streams, and subjects determine eligibility; a board or a broad Science/Engineering label alone does not. Middle school and later learners can qualify through a coding subject. Early years and primary profiles are excluded.

The workspace offers writing, running, and debugging without a lessons submodule. On first entry, it suggests **Add subject**, **Start learning** (notebook preparation), and **Create plan**, in that order. Completed steps disappear, the next missing step is recommended, and **Continue to compiler** dismisses setup. Drafts and setup progress belong to the active academic profile and sync to MongoDB, with a browser checkpoint for interrupted saves.

**Try to solve?** suggests three beginner questions from a curated bank of ten. Python, JavaScript, C, C++, and Java solutions run against five input/output cases; the results show each case and any output mismatch or execution error. Practice drafts, the selected language, and solved history save separately on the device for each academic profile. The first fully correct solution to each question version earns **10 XP**, shown in CodeMatrix Insights and Analytics → Global momentum → Coding rewards, with a bottom-right award toast. Repeated solves do not award XP again; ordinary compiler runs retain their separate four-success reward rule.

| Language | Execution and debugging |
| --- | --- |
| Python | Pyodide 0.27.7, with automatic loading of imported bundled packages (including pandas, NumPy and Matplotlib), live terminal input, exceptions and up to 200 recorded line/variable steps. Variables are captured before each line. |
| JavaScript | QuickJS 0.32.0 adapter with console output, runtime errors, synchronous `readLine()` / `prompt()` input, and awaited code/timers. |
| SQL | sql.js 1.13.0 (SQLite dialect). Each run gets a fresh `students(id, name, age, grade, marks)` practice database; results are bounded tables. |
| HTML / CSS / JavaScript | Combined isolated webpage preview. JavaScript in `script.js`, inline HTML scripts, and inline event handlers run with cooperative loop and recursion guards. External resources remain blocked. |
| C / C++ | Bundled WebAssembly Clang, C11 / C++17, standard console input/output and compiler errors. C++ includes the standard library. |
| Java | Bundled Doppio JVM 0.5.0 and OpenJDK 8 class library/compiler. Use Java 8 syntax and a `Main` class in `Main.java`; `Scanner` and buffered console input are supported. |

Select **Run code**, then type directly beside the program's prompt in the output terminal and press **Enter**. Blank lines are allowed. **End input** (or Ctrl+D) sends EOF; **Stop** terminates the isolated worker. There is no separate input box to fill before running. Output/Debug/Preview and the web file tabs use compact rounded controls.

**No compiler API key, paid subscription, Docker, local compiler installation, or new `.env` values are needed.** Use an updated Chrome or Edge browser: C/C++ and interactive Python require WebAssembly JSPI. Unsupported browsers display an explanation when running. C/C++ downloads roughly 60 MB and Java roughly 40 MB on first use; allow the first compilation to finish. These assets are served by the frontend and normal hosting/bandwidth costs still apply. Python and SQLite load pinned runtime files from jsDelivr. Offline execution is not guaranteed.

For local development:

```sh
npm ci
npm run dev
```

Run the existing application backend as usual for login and draft synchronization. Student programs execute in a fresh browser worker inside an opaque-origin iframe; they do not run as processes on the app server. Programs get no access to account storage or arbitrary network resources. The compiler supports console exercises, standard libraries and Python packages bundled with the pinned Pyodide release. Imports and their dependencies load before the execution timer starts, and bundled imports in the initial import block initialize during preparation. Installer messages do not appear in program output. Installing packages from PyPI or arbitrary URLs, operating-system integration, Java GUI, and multi-file project tooling are unsupported. Matplotlib uses the Agg backend for figure creation/saving; the terminal does not display plots or download generated files. C/C++ file-system operations beyond stdin/stdout are unsupported. Java's temporary files disappear after every run.

Runtime loading/compilation has a two-minute deadline. Execution has a cumulative 10-second deadline, excluding time waiting for terminal input (up to five minutes per prompt). Input and output are bounded. Debug shows compiler/runtime errors and source locations; Python additionally supports stepping through a recorded trace. Full live breakpoint debugging is not provided.

`npm run build` verifies the bundled runtime checksums before building. To restore or rebuild compiler assets, run `npm run codematrix:assets` (requires internet, `tar`, and installed npm dependencies). Sources and hashes are pinned in `scripts/code-matrix/sources.json`; bundled assets and license notices live under `public/code-matrix/runtime`. Include this directory when publishing the frontend. Vite, Vite preview, Express, and Vercel configurations allow the isolated runtime to fetch these public files with CORS; other hosts need `Access-Control-Allow-Origin: *` on this directory and must serve its files before the SPA fallback.

Python's sandbox permits only exact package filenames from the pinned release's lock file. After changing the Pyodide runtime version, regenerate this allowlist with `node scripts/code-matrix/python-packages.mjs --build`; use `--check` to compare it with the published lock file (both commands require internet).

The existing authenticated Judge0 API endpoints remain available for older clients, but the CodeMatrix page does not call them. `JUDGE0_CE_*` variables are optional and can stay blank for this browser compiler.

**Optional AI Code Assistant:** Set `CODEMATRIX_AI_API_KEY` to a dedicated Groq API key in the backend environment and restart the server. It never falls back to the main Groq key and must not use a `VITE_` prefix. `CODEMATRIX_AI_MODEL` defaults to `openai/gpt-oss-20b`; overrides must support strict JSON schema responses. Running code remains free of AI credit charges.

After a code error, students can choose **Review this error** to request focused hints, pitfalls, a source location, and a test to try. The assistant is instructed to leave the solution to the student; responses are validated as bounded prose without code blocks. The cost is shown before the request: `AI_CREDIT_COST_CODE_REVIEW` defaults to **1 credit** from that user's existing monthly allowance, shared across their academic profiles. There is no separate global app-credit pool for this feature; provider billing and rate limits still apply to the dedicated key. Identical saved reviews replay without another charge while retained in the usage ledger. Failed generation releases the reserved credit; uncertain network results can be retrieved by retrying the same review. Editing code marks an earlier review as outdated until the student runs the updated code.

Incomplete or invalid hints receive one automatic corrective attempt within the same 40-second deadline and credit reservation. Each attempt is checked by the prose validator; if neither succeeds, the credit is refunded. GPT-OSS uses low reasoning effort to leave room for the final hint within the output budget.

Run focused regression checks with `node --test src/utils/codeMatrix*.test.js server/codeMatrix*.test.js`. Coverage includes profile eligibility, setup progress, drafts, authentication/scope boundaries, compiler adapter failures, cancellation, output limits, and preview guards.

For real browser runtime checks, start Vite and open `/scripts/code-matrix/browser-smoke.html`, then select **Run smoke tests**. The page checks C/C++ standard input, Java Scanner/EOF, JavaScript input after `await`, Python blank input/EOF, scientific package imports, figure creation and missing-package errors, SQLite tables, error line numbers, cancellation, and the execution deadline. Append `?language=javascript` to check one language. This development fixture is not included in the application build.

## 📄 License

This project is licensed under the MIT License. Developed for Divyen R M.
