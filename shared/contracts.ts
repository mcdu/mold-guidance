import { z } from "zod";

export const questionIds = [
  "affectedArea",
  "activeMoisture",
  "surfaceMaterial",
  "specialHazard",
  "healthContext"
] as const;

export type QuestionId = (typeof questionIds)[number];

export const answersSchema = z.object({
  affectedArea: z.enum(["tiny", "small", "medium", "large", "unknown"]),
  activeMoisture: z.enum(["yes", "no", "unknown"]),
  surfaceMaterial: z.enum(["porous", "hard", "mixed", "unknown"]),
  specialHazard: z.enum(["none", "hvac", "sewage", "both", "unknown"]),
  healthContext: z.enum(["none", "symptoms", "vulnerable", "urgent"])
});

export type AssessmentAnswers = z.infer<typeof answersSchema>;

export const moistureContextSchema = z.enum([
  "likely",
  "possible",
  "not_apparent",
  "unknown"
]);

export type MoistureContext = z.infer<typeof moistureContextSchema>;

const confidenceSchema = z.enum(["low", "medium", "high"]);

const factorAssessment = <T extends z.ZodType>(value: T) =>
  z.object({
    value,
    confidence: confidenceSchema,
    basis: z.string().min(1)
  });

export const evidenceSchema = z.object({
  visibleObservations: z.array(z.string().min(1)).min(1).max(5),
  imageLimitations: z.array(z.string().min(1)).min(1).max(4),
  contextAssessments: z.object({
    location: factorAssessment(z.string().min(2).max(160)),
    moistureInvolvement: factorAssessment(moistureContextSchema)
  }),
  factorAssessments: z.object({
    affectedArea: factorAssessment(
      z.enum(["tiny", "small", "medium", "large", "unknown"])
    ),
    activeMoisture: factorAssessment(z.enum(["yes", "no", "unknown"])),
    surfaceMaterial: factorAssessment(
      z.enum(["porous", "hard", "mixed", "unknown"])
    ),
    specialHazard: factorAssessment(
      z.enum(["none", "hvac", "sewage", "both", "unknown"])
    )
  })
});

export type VisualEvidence = z.infer<typeof evidenceSchema>;

export const aiDebugSchema = z.object({
  endpoint: z.literal("POST /v1/responses"),
  request: z.unknown(),
  response: z.unknown(),
  note: z.string()
});

export type AiDebug = z.infer<typeof aiDebugSchema>;

export const intakePhotoSchema = z.object({
  photoId: z.string(),
  humanContent: z.enum([
    "none",
    "incidental_body_part",
    "person_visible",
    "sensitive_body_content"
  ]),
  humanContentConfidence: confidenceSchema,
  usability: z.enum(["usable", "unusable"]),
  usabilityConfidence: confidenceSchema,
  issues: z.array(
    z.enum([
      "face_visible",
      "person_prominent",
      "sensitive_body_content",
      "unreadable",
      "unrelated",
      "screenshot_or_document",
      "personal_information"
    ])
  ),
  areaGroup: z.string(),
  location: z.string(),
  areaConfidence: confidenceSchema,
  basis: z.string()
});

export const intakeResponseSchema = z.object({
  photos: z.array(intakePhotoSchema).min(1).max(5),
  groups: z.array(
    z.object({
      groupId: z.string(),
      label: z.string(),
      photoIds: z.array(z.string()).min(1)
    })
  ),
  sameAffectedArea: z.boolean(),
  sameAreaConfidence: confidenceSchema,
  requiresReview: z.boolean(),
  reviewReasons: z.array(
    z.enum(["person_or_privacy", "unusable_photo", "multiple_areas"])
  ),
  debug: aiDebugSchema.optional()
});

export type IntakePhoto = z.infer<typeof intakePhotoSchema>;
export type IntakeResponse = z.infer<typeof intakeResponseSchema>;

export const analyzeResponseSchema = z.object({
  mode: z.enum(["mock", "live"]),
  evidence: evidenceSchema,
  questionIds: z.array(z.enum(questionIds)),
  prefilledAnswers: answersSchema.partial(),
  contextEstimates: z.array(
    z.object({
      field: z.enum(["location", "moistureContext"]),
      value: z.string(),
      confidence: z.enum(["medium", "high"]),
      basis: z.string()
    })
  ),
  autoFilled: z.array(
    z.object({
      questionId: z.enum(questionIds),
      value: z.string(),
      confidence: z.enum(["medium", "high"]),
      basis: z.string()
    })
  ),
  trace: z.array(
    z.object({
      stage: z.string(),
      status: z.enum(["complete", "warning"]),
      detail: z.string()
    })
  ),
  debug: aiDebugSchema.optional()
});

export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;

export const assessRequestSchema = z.object({
  location: z.string().min(2).max(160),
  moistureContext: moistureContextSchema,
  evidence: evidenceSchema,
  answers: answersSchema,
  answerSources: z
    .object({
      affectedArea: z.enum(["photo", "user"]),
      activeMoisture: z.enum(["photo", "user"]),
      surfaceMaterial: z.enum(["photo", "user"]),
      specialHazard: z.enum(["photo", "user"]),
      healthContext: z.enum(["photo", "user"])
    })
    .partial()
    .optional(),
  contextSources: z
    .object({
      location: z.enum(["photo", "user"]),
      moistureContext: z.enum(["photo", "user"])
    })
    .partial()
    .optional()
});

export type AssessRequest = z.infer<typeof assessRequestSchema>;

export const outcomeSchema = z.enum([
  "document_monitor",
  "request_maintenance",
  "professional_review",
  "medical_guidance"
]);

export type Outcome = z.infer<typeof outcomeSchema>;

export const assessmentResponseSchema = z.object({
  outcome: outcomeSchema,
  headline: z.string(),
  summary: z.string(),
  reasons: z.array(z.string()),
  immediateSteps: z.array(z.string()),
  report: z.object({
    subject: z.string(),
    message: z.string(),
    incidentId: z.string(),
    createdAt: z.string()
  }),
  sources: z.array(
    z.object({
      title: z.string(),
      url: z.string().url()
    })
  ),
  trace: z.array(
    z.object({
      stage: z.string(),
      status: z.enum(["complete", "warning"]),
      detail: z.string()
    })
  ),
  disclaimer: z.string()
});

export type AssessmentResponse = z.infer<typeof assessmentResponseSchema>;

export const questions: Record<
  QuestionId,
  {
    title: string;
    help: string;
    options: Array<{ value: string; label: string }>;
  }
> = {
  affectedArea: {
    title: "About how much area is affected?",
    help: "A rough estimate is enough. Ten square feet is roughly 3 ft by 3 ft.",
    options: [
      { value: "tiny", label: "Coin-sized spots" },
      { value: "small", label: "Smaller than 3 × 3 ft" },
      { value: "medium", label: "About 3 × 3 ft" },
      { value: "large", label: "Larger than 3 × 3 ft" },
      { value: "unknown", label: "Not sure" }
    ]
  },
  activeMoisture: {
    title: "Is there active moisture?",
    help: "Examples include a current leak, dampness, condensation, or a wet surface.",
    options: [
      { value: "yes", label: "Yes" },
      { value: "no", label: "No" },
      { value: "unknown", label: "Not sure" }
    ]
  },
  surfaceMaterial: {
    title: "What material is affected?",
    help: "Porous materials can retain moisture below the visible surface.",
    options: [
      { value: "porous", label: "Drywall, plaster, ceiling tile, carpet, or fabric" },
      { value: "hard", label: "Tile, metal, glass, plastic, or concrete" },
      { value: "mixed", label: "Several materials" },
      { value: "unknown", label: "Not sure" }
    ]
  },
  specialHazard: {
    title: "Could sewage or HVAC be involved?",
    help: "Examples include contaminated floodwater, air vents, ducts, or an air handler.",
    options: [
      { value: "none", label: "Neither" },
      { value: "hvac", label: "HVAC or air vent" },
      { value: "sewage", label: "Sewage or contaminated water" },
      { value: "both", label: "Both" },
      { value: "unknown", label: "Not sure" }
    ]
  },
  healthContext: {
    title: "Any health concerns in the household?",
    help: "This does not diagnose symptoms. It changes how cautiously the app recommends responding.",
    options: [
      { value: "none", label: "No current concerns" },
      { value: "symptoms", label: "Possible irritation or breathing symptoms" },
      { value: "vulnerable", label: "Asthma, lung disease, or immune suppression" },
      { value: "urgent", label: "Severe trouble breathing or urgent symptoms" }
    ]
  }
};
