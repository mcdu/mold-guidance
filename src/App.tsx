import { useEffect, useMemo, useState } from "react";
import {
  analyzeResponseSchema,
  assessmentResponseSchema,
  intakeResponseSchema,
  questions,
  type AiDebug,
  type AnalyzeResponse,
  type AssessmentAnswers,
  type AssessmentResponse,
  type IntakePhoto,
  type IntakeResponse,
  type MoistureContext,
  type QuestionId
} from "../shared/contracts";

type AppStep = "upload" | "intake" | "questions" | "result";
type Mode = "mock" | "live";
type AnswerSource = "photo" | "user";
type EditableEstimate = QuestionId | "location" | "moistureContext";

const MAX_PHOTOS = 5;
const initialAnswers: Partial<AssessmentAnswers> = {};

const outcomeTone: Record<AssessmentResponse["outcome"], string> = {
  document_monitor: "calm",
  request_maintenance: "action",
  professional_review: "urgent",
  medical_guidance: "health"
};

function Icon({
  name,
  size = 22
}: {
  name:
    | "camera"
    | "shield"
    | "arrow"
    | "check"
    | "document"
    | "copy"
    | "download"
    | "refresh"
    | "spark"
    | "info";
  size?: number;
}) {
  const paths = {
    camera: (
      <>
        <path d="M4 7.5h3l1.4-2h7.2l1.4 2h3v11H4z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
    shield: <path d="M12 3l7 3v5c0 4.6-2.8 8.1-7 10-4.2-1.9-7-5.4-7-10V6z" />,
    arrow: <path d="M5 12h13M14 7l5 5-5 5" />,
    check: <path d="M5 12.5l4 4L19 7" />,
    document: (
      <>
        <path d="M7 3h7l4 4v14H7z" />
        <path d="M14 3v5h5M10 12h5M10 16h5" />
      </>
    ),
    copy: (
      <>
        <rect x="8" y="8" width="11" height="12" rx="2" />
        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2" />
      </>
    ),
    download: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
    refresh: <path d="M20 7v5h-5M4 17v-5h5M18.5 9A7 7 0 0 0 6 6.5L4 9M5.5 15A7 7 0 0 0 18 17.5l2-2.5" />,
    spark: <path d="M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5zM19 17l.7 2.3L22 20l-2.3.7L19 23l-.7-2.3L16 20l2.3-.7z" />,
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7.5v.1" />
      </>
    )
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function Progress({ step }: { step: AppStep }) {
  const current = step === "upload" || step === "intake" ? 1 : step === "questions" ? 2 : 3;
  return (
    <div className="progress" aria-label={`Step ${current} of 3`}>
      {["Add photos", "Clarify", "Get report"].map((label, index) => {
        const number = index + 1;
        const state = number < current ? "done" : number === current ? "current" : "";
        return (
          <div className={`progress-step ${state}`} key={label}>
            <span>{number < current ? <Icon name="check" size={15} /> : number}</span>
            <small>{label}</small>
          </div>
        );
      })}
    </div>
  );
}

function Trace({
  entries,
  title = "Harness activity"
}: {
  entries: Array<{ stage: string; status: "complete" | "warning"; detail: string }>;
  title?: string;
}) {
  return (
    <details className="trace">
      <summary>
        <span className="trace-summary-icon">
          <Icon name="spark" size={18} />
        </span>
        <span>
          <strong>{title}</strong>
          <small>{entries.length} recorded steps</small>
        </span>
        <span className="trace-open">View trace</span>
      </summary>
      <div className="trace-list">
        {entries.map((entry, index) => (
          <div className="trace-entry" key={`${entry.stage}-${index}`}>
            <span className={`trace-dot ${entry.status}`} />
            <div>
              <strong>{entry.stage}</strong>
              <p>{entry.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

function ApiDebug({
  debug,
  previews,
  title = "OpenAI API debug"
}: {
  debug: AiDebug;
  previews: Array<{ file: File; url: string }>;
  title?: string;
}) {
  return (
    <details className="api-debug">
      <summary>
        <span>
          <strong>{title}</strong>
          <small>Development only · prompt, attachments, and raw response</small>
        </span>
        <span className="trace-open">Inspect call</span>
      </summary>
      <div className="api-debug-body">
        <p className="api-debug-note">{debug.note}</p>
        <div className="api-debug-photos">
          {previews.map((preview, index) => (
            <figure key={`${preview.file.name}-debug-${index}`}>
              <img src={preview.url} alt={`API attachment ${index + 1}`} />
              <figcaption>
                {preview.file.name} · {(preview.file.size / 1024).toFixed(0)} KB
              </figcaption>
            </figure>
          ))}
        </div>
        <section>
          <h3>Request · {debug.endpoint}</h3>
          <pre>{JSON.stringify(debug.request, null, 2)}</pre>
        </section>
        <section>
          <h3>Raw response</h3>
          <pre>{JSON.stringify(debug.response, null, 2)}</pre>
        </section>
      </div>
    </details>
  );
}

function isBlockedPhoto(photo: IntakePhoto) {
  return (
    ((photo.humanContent === "person_visible" ||
      photo.humanContent === "sensitive_body_content") &&
      photo.humanContentConfidence !== "low") ||
    photo.issues.includes("face_visible") ||
    photo.issues.includes("person_prominent") ||
    photo.issues.includes("sensitive_body_content") ||
    (photo.usability === "unusable" &&
      photo.usabilityConfidence !== "low") ||
    photo.issues.includes("personal_information")
  );
}

function needsPhotoConfirmation(photo: IntakePhoto) {
  return (
    !isBlockedPhoto(photo) &&
    ((photo.humanContent === "person_visible" ||
      photo.humanContent === "sensitive_body_content") ||
      photo.usability === "unusable" ||
      photo.issues.includes("face_visible") ||
      photo.issues.includes("person_prominent") ||
      photo.issues.includes("sensitive_body_content"))
  );
}

export default function App() {
  const [step, setStep] = useState<AppStep>("upload");
  const [files, setFiles] = useState<File[]>([]);
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState<Mode>("mock");
  const [liveAvailable, setLiveAvailable] = useState(false);
  const [mockScenario, setMockScenario] = useState<
    "small_patch" | "water_damage" | "uncertain"
  >("small_patch");
  const [intake, setIntake] = useState<IntakeResponse | null>(null);
  const [excludedPhotoIds, setExcludedPhotoIds] = useState<string[]>([]);
  const [confirmedPhotoIds, setConfirmedPhotoIds] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [answers, setAnswers] = useState(initialAnswers);
  const [answerSources, setAnswerSources] = useState<
    Partial<Record<QuestionId, AnswerSource>>
  >({});
  const [locationSource, setLocationSource] = useState<AnswerSource>("user");
  const [moistureContext, setMoistureContext] =
    useState<MoistureContext>("unknown");
  const [moistureContextSource, setMoistureContextSource] =
    useState<AnswerSource>("user");
  const [visibleContextEstimates, setVisibleContextEstimates] = useState<
    Array<"location" | "moistureContext">
  >([]);
  const [editingEstimate, setEditingEstimate] =
    useState<EditableEstimate | null>(null);
  const [questionQueue, setQuestionQueue] = useState<QuestionId[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [assessment, setAssessment] = useState<AssessmentResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState("Preparing evidence…");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const previews = useMemo(
    () => files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [files]
  );

  useEffect(
    () => () => {
      previews.forEach((preview) => URL.revokeObjectURL(preview.url));
    },
    [previews]
  );

  useEffect(() => {
    fetch("/api/health")
      .then((response) => response.json())
      .then((data) => setLiveAvailable(data.mode === "live-available"))
      .catch(() => setLiveAvailable(false));
  }, []);

  const currentQuestionId = questionQueue[questionIndex];
  const currentQuestion = currentQuestionId ? questions[currentQuestionId] : null;

  function addFiles(list: FileList | null) {
    if (!list) return;
    const selected = Array.from(list)
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, Math.max(0, MAX_PHOTOS - files.length));
    setFiles((current) => [...current, ...selected].slice(0, MAX_PHOTOS));
    setError("");
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  async function useDemoPhoto() {
    const response = await fetch("/demo-wall.png");
    const blob = await response.blob();
    setFiles([new File([blob], "illustrative-bathroom-wall.png", { type: "image/png" })]);
    setError("");
  }

  async function handleAnalyze() {
    if (!files.length) {
      setError("Add at least one photo to start the incident record.");
      return;
    }
    setBusy(true);
    setBusyMessage(mode === "live" ? "Checking photos…" : "Preparing evidence…");
    setError("");

    try {
      if (mode === "live") {
        const intakeForm = new FormData();
        files.forEach((file) => intakeForm.append("photos", file));
        const intakeResponse = await fetch("/api/intake", {
          method: "POST",
          body: intakeForm
        });
        const intakePayload = await intakeResponse.json();
        if (!intakeResponse.ok) {
          throw new Error(intakePayload.error || "Photo intake failed.");
        }
        const parsedIntake = intakeResponseSchema.parse(intakePayload);
        setIntake(parsedIntake);
        const blockedIds = parsedIntake.photos
          .filter(isBlockedPhoto)
          .map((photo) => photo.photoId);
        setExcludedPhotoIds(blockedIds);
        setConfirmedPhotoIds([]);

        if (parsedIntake.requiresReview) {
          setStep("intake");
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      }

      setBusyMessage("Analyzing the affected area…");
      await runAnalysis(files);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runAnalysis(selectedFiles: File[]) {
    const form = new FormData();
    selectedFiles.forEach((file) => form.append("photos", file));
    form.append("location", location.trim());
    form.append("mode", mode);
    form.append("mockScenario", mockScenario);

    const response = await fetch("/api/analyze", { method: "POST", body: form });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Analysis failed.");
    const parsed = analyzeResponseSchema.parse(payload);
    const inferredLocation = parsed.contextEstimates.find(
        (item) => item.field === "location"
      );
    const inferredMoisture = parsed.contextEstimates.find(
        (item) => item.field === "moistureContext"
      );
    const appliedContextEstimates: Array<"location" | "moistureContext"> = [];
    setFiles(selectedFiles);
    setAnalysis(parsed);
    if (!location.trim() && inferredLocation) {
      setLocation(inferredLocation.value);
      setLocationSource("photo");
      appliedContextEstimates.push("location");
    } else {
      setLocationSource("user");
    }
    if (inferredMoisture) {
      setMoistureContext(inferredMoisture.value as MoistureContext);
      setMoistureContextSource("photo");
      appliedContextEstimates.push("moistureContext");
    } else {
      setMoistureContext("unknown");
      setMoistureContextSource("user");
    }
    setVisibleContextEstimates(appliedContextEstimates);
    setAnswers(parsed.prefilledAnswers);
    setAnswerSources(
      Object.fromEntries(
        parsed.autoFilled.map((item) => [item.questionId, "photo"])
      ) as Partial<Record<QuestionId, AnswerSource>>
    );
    setQuestionQueue(parsed.questionIds);
    setQuestionIndex(0);
    setStep("questions");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function filesForPhotoIds(photoIds: string[]) {
    return photoIds
      .filter((photoId) => !excludedPhotoIds.includes(photoId))
      .map((photoId) => files[Number(photoId.replace("photo-", "")) - 1])
      .filter((file): file is File => Boolean(file));
  }

  function canUsePhotoIds(photoIds: string[]) {
    return photoIds
      .filter((photoId) => !excludedPhotoIds.includes(photoId))
      .every((photoId) => {
        const photo = intake?.photos.find((item) => item.photoId === photoId);
        return (
          !photo ||
          !needsPhotoConfirmation(photo) ||
          confirmedPhotoIds.includes(photoId)
        );
      });
  }

  async function continueFromIntake(photoIds: string[]) {
    const selectedFiles = filesForPhotoIds(photoIds);
    if (!selectedFiles.length) {
      setError("No usable photos remain in this selection.");
      return;
    }
    if (!canUsePhotoIds(photoIds)) {
      setError("Confirm or remove each photo that may contain identifying or sensitive content.");
      return;
    }

    setBusy(true);
    setBusyMessage("Analyzing the affected area…");
    setError("");
    const selectedIds = new Set(photoIds);
    setPendingFiles(
      intake
        ? intake.photos
            .filter(
              (photo) =>
                !selectedIds.has(photo.photoId) &&
                !excludedPhotoIds.includes(photo.photoId)
            )
            .map(
              (photo) =>
                files[Number(photo.photoId.replace("photo-", "")) - 1]
            )
            .filter((file): file is File => Boolean(file))
        : []
    );
    try {
      await runAnalysis(selectedFiles);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseAnswer(value: string) {
    if (!currentQuestionId || !analysis) return;
    const nextAnswers = { ...answers, [currentQuestionId]: value };
    setAnswers(nextAnswers);
    const nextAnswerSources = {
      ...answerSources,
      [currentQuestionId]: "user" as const
    };
    setAnswerSources(nextAnswerSources);

    if (questionIndex < questionQueue.length - 1) {
      setTimeout(() => setQuestionIndex((current) => current + 1), 140);
      return;
    }

    if (location.trim().length < 2) {
      setError("Add or confirm the location before creating the report.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location,
          moistureContext,
          evidence: analysis.evidence,
          answers: nextAnswers,
          answerSources: nextAnswerSources,
          contextSources: {
            location: locationSource,
            moistureContext: moistureContextSource
          }
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Assessment failed.");
      setAssessment(assessmentResponseSchema.parse(payload));
      setStep("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Assessment failed.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep("upload");
    setFiles([]);
    setLocation("");
    setIntake(null);
    setExcludedPhotoIds([]);
    setConfirmedPhotoIds([]);
    setPendingFiles([]);
    setAnalysis(null);
    setAnswers({});
    setAnswerSources({});
    setLocationSource("user");
    setMoistureContext("unknown");
    setMoistureContextSource("user");
    setVisibleContextEstimates([]);
    setEditingEstimate(null);
    setQuestionQueue([]);
    setQuestionIndex(0);
    setAssessment(null);
    setError("");
    setCopied(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startPendingIncident() {
    const nextFiles = pendingFiles;
    setStep("upload");
    setFiles(nextFiles);
    setLocation("");
    setIntake(null);
    setExcludedPhotoIds([]);
    setConfirmedPhotoIds([]);
    setPendingFiles([]);
    setAnalysis(null);
    setAnswers({});
    setAnswerSources({});
    setLocationSource("user");
    setMoistureContext("unknown");
    setMoistureContextSource("user");
    setVisibleContextEstimates([]);
    setEditingEstimate(null);
    setQuestionQueue([]);
    setQuestionIndex(0);
    setAssessment(null);
    setError("");
    setCopied(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function copyReport() {
    if (!assessment) return;
    await navigator.clipboard.writeText(
      `${assessment.report.subject}\n\n${assessment.report.message}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function downloadReport() {
    if (!assessment) return;
    const content = `${assessment.report.subject}

Incident: ${assessment.report.incidentId}
Created: ${new Date(assessment.report.createdAt).toLocaleString()}

${assessment.report.message}

Guidance:
${assessment.sources.map((source) => `${source.title}: ${source.url}`).join("\n")}

${assessment.disclaimer}
`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${assessment.report.incidentId}-mold-incident.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const combinedTrace = assessment && analysis ? [...analysis.trace, ...assessment.trace] : [];
  const answerLabel = (questionId: QuestionId, value: string) =>
    questions[questionId].options.find((option) => option.value === value)?.label ??
    value;
  const moistureContextLabels: Record<MoistureContext, string> = {
    likely: "Likely moisture involvement",
    possible: "Possible moisture involvement",
    not_apparent: "Moisture involvement not apparent",
    unknown: "Not sure"
  };
  const moistureContextOptions = Object.entries(moistureContextLabels) as Array<
    [MoistureContext, string]
  >;

  function correctEstimatedAnswer(questionId: QuestionId, value: string) {
    setAnswers((current) => ({ ...current, [questionId]: value }));
    setAnswerSources((current) => ({ ...current, [questionId]: "user" }));
    setEditingEstimate(null);
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); reset(); }}>
          <span className="brand-mark"><Icon name="shield" size={23} /></span>
          <span>Mold<span>Note</span></span>
        </a>
        <span className="tenant-tool">Tenant incident tool</span>
      </header>

      <main>
        <Progress step={step} />

        {step === "upload" && (
          <section className="screen upload-screen">
            <div className="hero-copy">
              <span className="eyebrow">Document first. Decide what to do next.</span>
              <h1>Turn concerning photos into a clear maintenance request.</h1>
              <p>
                Add photos of one affected area in your apartment. MoldNote records visible
                evidence, asks the safety questions a photo cannot answer, and creates a
                tenant-ready report.
              </p>
            </div>

            <div className="mode-card">
              <div>
                <strong>Analysis mode</strong>
                <small>
                  {liveAvailable
                    ? "A server API key is configured."
                    : "No API key found. Mock mode is ready for the demo."}
                </small>
              </div>
              <div className="segmented" role="group" aria-label="Analysis mode">
                <button
                  className={mode === "mock" ? "active" : ""}
                  onClick={() => setMode("mock")}
                  type="button"
                >
                  Mock
                </button>
                <button
                  className={mode === "live" ? "active" : ""}
                  onClick={() => setMode("live")}
                  disabled={!liveAvailable}
                  type="button"
                >
                  Live AI
                </button>
              </div>
            </div>

            {mode === "mock" && (
              <div className="mock-banner">
                <Icon name="info" size={20} />
                <div>
                  <strong>Demo mode does not inspect your photo.</strong>
                  <p>Choose simulated visual evidence, then test the real interview, rules, guardrails, and report.</p>
                  <select
                    value={mockScenario}
                    onChange={(event) =>
                      setMockScenario(event.target.value as typeof mockScenario)
                    }
                    aria-label="Mock visual evidence"
                  >
                    <option value="small_patch">Small localized patch</option>
                    <option value="water_damage">Visible water damage</option>
                    <option value="uncertain">Unclear or low-quality photo</option>
                  </select>
                </div>
              </div>
            )}

            <div className="form-card">
              <div className="form-section">
                <div className="section-heading">
                  <span>1</span>
                  <div>
                    <h2>Add up to five photos of the same affected area</h2>
                    <p>Include a wide view, close-ups, and alternate angles. Start a separate incident for another location.</p>
                  </div>
                </div>

                {files.length === 0 ? (
                  <>
                    <label className="photo-drop">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        capture="environment"
                        multiple
                        onChange={(event) => addFiles(event.target.files)}
                      />
                      <span className="photo-icon"><Icon name="camera" size={32} /></span>
                      <strong>Take or choose photos of this area</strong>
                      <small>Up to 5 · JPEG, PNG, WEBP or GIF · 5 MB each</small>
                    </label>
                    {mode === "mock" && (
                      <button className="demo-photo-button" type="button" onClick={useDemoPhoto}>
                        Use built-in illustrative photo
                      </button>
                    )}
                  </>
                ) : (
                  <div className="photo-grid">
                    {previews.map((preview, index) => (
                      <div className="photo-preview" key={`${preview.file.name}-${index}`}>
                        <img src={preview.url} alt={`Uploaded evidence ${index + 1}`} />
                        <button type="button" onClick={() => removeFile(index)} aria-label="Remove photo">
                          ×
                        </button>
                      </div>
                    ))}
                    {files.length < MAX_PHOTOS && (
                      <label className="photo-add">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          capture="environment"
                          multiple
                          onChange={(event) => addFiles(event.target.files)}
                        />
                        <Icon name="camera" size={24} />
                        <span>Add</span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="form-section location-section">
                <div className="section-heading">
                  <span>2</span>
                  <div>
                    <h2>Where did you find it?</h2>
                    <p>Be specific enough for a maintenance team to locate it.</p>
                  </div>
                </div>
                <label>
                  <span>Location in the property <small>(optional)</small></span>
                  <input
                    value={location}
                    onChange={(event) => {
                      setLocation(event.target.value);
                      setLocationSource("user");
                    }}
                    placeholder="Leave blank and Live AI will estimate it"
                    maxLength={160}
                  />
                </label>
              </div>

              {error && <div className="error-message">{error}</div>}

              <button className="primary-button" type="button" onClick={handleAnalyze} disabled={busy}>
                {busy ? <span className="spinner" /> : <Icon name="spark" size={20} />}
                {busy ? busyMessage : "Start guided assessment"}
                {!busy && <Icon name="arrow" size={20} />}
              </button>
            </div>

            <div className="safety-line">
              <Icon name="shield" size={18} />
              <span>
                Hands or arms used to show the problem are okay. Avoid faces,
                identifiable people, sensitive content, and private documents.
              </span>
            </div>
          </section>
        )}

        {step === "intake" && intake && (
          <section className="screen intake-screen">
            <div className="intake-heading">
              <span className="eyebrow">Photo check needs your input</span>
              <h1>Review these photos before analysis</h1>
              <p>
                We only interrupt when a photo may have a privacy issue, cannot
                document the property condition, or appears to show another area.
              </p>
            </div>

            <div className="intake-photo-list">
              {intake.photos.map((photo) => {
                const index = Number(photo.photoId.replace("photo-", "")) - 1;
                const preview = previews[index];
                const blocked = isBlockedPhoto(photo);
                const needsConfirmation = needsPhotoConfirmation(photo);
                const excluded = excludedPhotoIds.includes(photo.photoId);
                const confirmed = confirmedPhotoIds.includes(photo.photoId);

                return (
                  <article
                    className={`intake-photo ${blocked ? "blocked" : ""} ${excluded ? "excluded" : ""}`}
                    key={photo.photoId}
                  >
                    {preview && (
                      <img
                        src={preview.url}
                        alt={`Uploaded photo ${index + 1}`}
                      />
                    )}
                    <div>
                      <div className="intake-photo-title">
                        <strong>Photo {index + 1}</strong>
                        <span>{photo.location || "Location uncertain"}</span>
                      </div>
                      <p>{photo.basis}</p>
                      {blocked && (
                        <div className="intake-warning">
                          This photo cannot be used because it may include an
                          identifiable person, sensitive content, private
                          information, or unusable content.
                        </div>
                      )}
                      {needsConfirmation && !blocked && !confirmed && !excluded && (
                        <div className="intake-warning">
                          {photo.humanContent === "person_visible" ||
                          photo.humanContent === "sensitive_body_content"
                            ? "This photo may contain an identifiable person or sensitive content. Confirm only if it does not."
                            : "This photo may not clearly document the property condition. Keep it only if the affected area is understandable."}
                        </div>
                      )}
                      {confirmed && (
                        <div className="intake-confirmed">
                          You confirmed that no identifiable person or sensitive
                          content is visible.
                        </div>
                      )}
                      <div className="intake-photo-actions">
                        {!blocked && needsConfirmation && !confirmed && !excluded && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmedPhotoIds((current) => [
                                ...current,
                                photo.photoId
                              ])
                            }
                          >
                            {photo.humanContent === "person_visible" ||
                            photo.humanContent === "sensitive_body_content"
                              ? "No identifying or sensitive content"
                              : "Keep this photo"}
                          </button>
                        )}
                        {!excluded ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExcludedPhotoIds((current) => [
                                ...current,
                                photo.photoId
                              ])
                            }
                          >
                            Remove from this incident
                          </button>
                        ) : (
                          <span>Removed</span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="intake-groups">
              {intake.groups.length > 1 ? (
                <>
                  <h2>Choose the affected area to document</h2>
                  <p>Each report should cover one general affected area.</p>
                  {intake.groups.map((group) => (
                    <button
                      className="group-choice"
                      type="button"
                      key={group.groupId}
                      disabled={
                        busy ||
                        filesForPhotoIds(group.photoIds).length === 0 ||
                        !canUsePhotoIds(group.photoIds)
                      }
                      onClick={() => continueFromIntake(group.photoIds)}
                    >
                      <span>
                        <strong>{group.label}</strong>
                        <small>
                          {filesForPhotoIds(group.photoIds).length} usable photo
                          {filesForPhotoIds(group.photoIds).length === 1 ? "" : "s"}
                        </small>
                      </span>
                      <Icon name="arrow" size={19} />
                    </button>
                  ))}
                  <button
                    className="same-area-button"
                    type="button"
                    disabled={
                      busy ||
                      !canUsePhotoIds(intake.photos.map((photo) => photo.photoId))
                    }
                    onClick={() =>
                      continueFromIntake(
                        intake.photos.map((photo) => photo.photoId)
                      )
                    }
                  >
                    These photos do show the same affected area
                  </button>
                </>
              ) : (
                <button
                  className="primary-button intake-continue"
                  type="button"
                  disabled={
                    busy ||
                    filesForPhotoIds(
                      intake.groups[0]?.photoIds ??
                        intake.photos.map((photo) => photo.photoId)
                    ).length === 0 ||
                    !canUsePhotoIds(intake.photos.map((photo) => photo.photoId))
                  }
                  onClick={() =>
                    continueFromIntake(
                      intake.groups[0]?.photoIds ??
                        intake.photos.map((photo) => photo.photoId)
                    )
                  }
                >
                  {busy ? <span className="spinner" /> : <Icon name="check" size={19} />}
                  {busy ? busyMessage : "Continue with usable photos"}
                </button>
              )}
            </div>

            {error && <div className="error-message">{error}</div>}

            {intake.debug && (
              <ApiDebug
                debug={intake.debug}
                previews={previews}
                title="OpenAI intake API debug"
              />
            )}

            <button
              className="secondary-button intake-back"
              type="button"
              onClick={() => {
                setIntake(null);
                setExcludedPhotoIds([]);
                setConfirmedPhotoIds([]);
                setStep("upload");
                setError("");
              }}
            >
              Back to replace photos
            </button>
          </section>
        )}

        {step === "questions" && analysis && currentQuestion && currentQuestionId && (
          <section className="screen questions-screen">
            <div className="evidence-card">
              <div className="evidence-header">
                <span className={`mode-pill ${analysis.mode}`}>{analysis.mode === "live" ? "Live analysis" : "Mock evidence"}</span>
                <span>Photo observations</span>
              </div>
              <ul>
                {analysis.evidence.visibleObservations.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <p className="limitation">{analysis.evidence.imageLimitations[0]}</p>
            </div>

            {(analysis.autoFilled.length > 0 ||
              visibleContextEstimates.length > 0) && (
              <div className="auto-filled-card">
                <div className="auto-filled-heading">
                  <span><Icon name="check" size={18} /></span>
                  <div>
                    <strong>Estimated from the photo</strong>
                    <p>These reasonably confident details were skipped. You can correct them.</p>
                  </div>
                </div>
                <div className="auto-filled-list">
                  {analysis.contextEstimates
                    .filter(
                      (item) =>
                        item.field === "location" &&
                        visibleContextEstimates.includes("location")
                    )
                    .map((item) => (
                      <div key={item.field}>
                        <span>Where was it found?</span>
                        <strong>
                          {location}
                          <em>
                            {locationSource === "user"
                              ? "corrected by you"
                              : `${item.confidence} confidence`}
                          </em>
                        </strong>
                        <small>{item.basis}</small>
                        {editingEstimate === "location" ? (
                          <div className="estimate-editor text-editor">
                            <input
                              value={location}
                              onChange={(event) => setLocation(event.target.value)}
                              maxLength={160}
                              aria-label="Correct estimated location"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (location.trim().length < 2) {
                                  setError("Enter a more specific location.");
                                  return;
                                }
                                setLocationSource("user");
                                setEditingEstimate(null);
                                setError("");
                              }}
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <button
                            className="estimate-edit"
                            type="button"
                            onClick={() => setEditingEstimate("location")}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ))}
                  {analysis.contextEstimates
                    .filter(
                      (item) =>
                        item.field === "moistureContext" &&
                        visibleContextEstimates.includes("moistureContext")
                    )
                    .map((item) => (
                      <div key={item.field}>
                        <span>Moisture context</span>
                        <strong>
                          {moistureContextLabels[moistureContext]}
                          <em>
                            {moistureContextSource === "user"
                              ? "corrected by you"
                              : `${item.confidence} confidence`}
                          </em>
                        </strong>
                        <small>{item.basis}</small>
                        {editingEstimate === "moistureContext" ? (
                          <div className="estimate-editor">
                            {moistureContextOptions.map(([value, label]) => (
                              <button
                                type="button"
                                key={value}
                                onClick={() => {
                                  setMoistureContext(value);
                                  setMoistureContextSource("user");
                                  setEditingEstimate(null);
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button
                            className="estimate-edit"
                            type="button"
                            onClick={() => setEditingEstimate("moistureContext")}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ))}
                  {analysis.autoFilled.map((item) => (
                    <div key={item.questionId}>
                      <span>{questions[item.questionId].title}</span>
                      <strong>
                        {answerLabel(
                          item.questionId,
                          String(answers[item.questionId] ?? item.value)
                        )}
                        <em>
                          {answerSources[item.questionId] === "user"
                            ? "corrected by you"
                            : `${item.confidence} confidence`}
                        </em>
                      </strong>
                      <small>{item.basis}</small>
                      {editingEstimate === item.questionId ? (
                        <div className="estimate-editor">
                          {questions[item.questionId].options.map((option) => (
                            <button
                              type="button"
                              key={option.value}
                              onClick={() =>
                                correctEstimatedAnswer(
                                  item.questionId,
                                  option.value
                                )
                              }
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <button
                          className="estimate-edit"
                          type="button"
                          onClick={() => setEditingEstimate(item.questionId)}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {location.trim().length < 2 && (
              <div className="location-confirm-card">
                <strong>Where in the property is this?</strong>
                <p>The photo did not provide a reliable location. Add one for the report.</p>
                <input
                  value={location}
                  onChange={(event) => {
                    setLocation(event.target.value);
                    setLocationSource("user");
                    setError("");
                  }}
                  placeholder="Example: bathroom ceiling above the shower"
                  maxLength={160}
                />
              </div>
            )}

            <div className="question-count">
              Question {questionIndex + 1} of {questionQueue.length}
            </div>
            <div className="question-card">
              <h1>{currentQuestion.title}</h1>
              <p>{currentQuestion.help}</p>
              <div className="answer-list">
                {currentQuestion.options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => chooseAnswer(option.value)}
                    disabled={busy}
                  >
                    <span>{option.label}</span>
                    <Icon name="arrow" size={19} />
                  </button>
                ))}
              </div>
              {questionIndex > 0 && (
                <button
                  className="back-button"
                  type="button"
                  onClick={() => setQuestionIndex((current) => current - 1)}
                  disabled={busy}
                >
                  Back
                </button>
              )}
              {busy && <div className="assessment-loading"><span className="spinner dark" /> Applying safety rules…</div>}
              {error && <div className="error-message">{error}</div>}
            </div>

            <Trace entries={analysis.trace} title="Harness loop so far" />
            {intake?.debug && (
              <ApiDebug
                debug={intake.debug}
                previews={previews}
                title="OpenAI intake API debug"
              />
            )}
            {analysis.debug && <ApiDebug debug={analysis.debug} previews={previews} />}
          </section>
        )}

        {step === "result" && assessment && analysis && (
          <section className="screen result-screen">
            <div className={`result-hero ${outcomeTone[assessment.outcome]}`}>
              <span className="result-icon"><Icon name="check" size={28} /></span>
              <div>
                <span className="eyebrow">Recommended next action</span>
                <h1>{assessment.headline}</h1>
                <p>{assessment.summary}</p>
              </div>
            </div>

            <div className="result-grid">
              <article className="result-card">
                <h2>Why this result</h2>
                <ul className="check-list">
                  {assessment.reasons.map((reason) => (
                    <li key={reason}><Icon name="check" size={17} /><span>{reason}</span></li>
                  ))}
                </ul>
              </article>

              <article className="result-card">
                <h2>What to do now</h2>
                <ol className="step-list">
                  {assessment.immediateSteps.map((item, index) => (
                    <li key={item}><span>{index + 1}</span><p>{item}</p></li>
                  ))}
                </ol>
              </article>
            </div>

            <article className="report-card">
              <div className="report-heading">
                <span className="report-icon"><Icon name="document" size={25} /></span>
                <div>
                  <span className="eyebrow">Ready to send</span>
                  <h2>Maintenance request</h2>
                </div>
              </div>
              <div className="subject-line">
                <span>Subject</span>
                <strong>{assessment.report.subject}</strong>
              </div>
              <pre>{assessment.report.message}</pre>
              <div className="report-actions">
                <button type="button" onClick={copyReport}>
                  <Icon name={copied ? "check" : "copy"} size={18} />
                  {copied ? "Copied" : "Copy message"}
                </button>
                <button type="button" onClick={downloadReport}>
                  <Icon name="download" size={18} />
                  Download record
                </button>
              </div>
              <div className="incident-meta">
                <span>{assessment.report.incidentId}</span>
                <span>{new Date(assessment.report.createdAt).toLocaleString()}</span>
              </div>
            </article>

            <Trace entries={combinedTrace} />
            {intake?.debug && (
              <ApiDebug
                debug={intake.debug}
                previews={previews}
                title="OpenAI intake API debug"
              />
            )}
            {analysis.debug && <ApiDebug debug={analysis.debug} previews={previews} />}

            <div className="sources-card">
              <h2>Guidance used</h2>
              {assessment.sources.map((source) => (
                <a href={source.url} target="_blank" rel="noreferrer" key={source.url}>
                  {source.title}<Icon name="arrow" size={17} />
                </a>
              ))}
              <p>{assessment.disclaimer}</p>
            </div>

            {pendingFiles.length > 0 && (
              <button
                className="primary-button"
                type="button"
                onClick={startPendingIncident}
              >
                <Icon name="camera" size={19} />
                Start next incident with {pendingFiles.length} remaining photo
                {pendingFiles.length === 1 ? "" : "s"}
              </button>
            )}

            <button className="secondary-button" type="button" onClick={reset}>
              <Icon name="refresh" size={19} />
              Start another incident
            </button>
          </section>
        )}
      </main>

      <footer>
        <span>MoldNote prototype</span>
        <span>Safety-bounded tenant documentation</span>
      </footer>
    </div>
  );
}
