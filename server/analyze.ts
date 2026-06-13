import OpenAI from "openai";
import {
  analyzeResponseSchema,
  evidenceSchema,
  questionIds,
  type AiDebug,
  type AnalyzeResponse,
  type AssessmentAnswers,
  type QuestionId,
  type VisualEvidence
} from "../shared/contracts.js";

export type UploadedImage = {
  dataUrl: string;
  filename: string;
};

export type AnalyzeInput = {
  images: UploadedImage[];
  location: string;
  mockScenario: "small_patch" | "water_damage" | "uncertain";
};

const mockEvidence: Record<AnalyzeInput["mockScenario"], VisualEvidence> = {
  small_patch: {
    visibleObservations: [
      "A localized cluster of dark discoloration is visible near a wall or ceiling edge.",
      "The surrounding surface appears mostly intact in the supplied view."
    ],
    imageLimitations: [
      "Mock mode did not inspect the uploaded photo.",
      "Appearance alone cannot confirm mold or identify a species."
    ],
    contextAssessments: {
      location: {
        value: "Wall or ceiling area",
        confidence: "low",
        basis: "Mock mode did not inspect the uploaded photo."
      },
      moistureInvolvement: {
        value: "unknown",
        confidence: "low",
        basis: "Mock mode cannot infer the environmental context."
      }
    },
    factorAssessments: {
      affectedArea: {
        value: "small",
        confidence: "low",
        basis: "The mock scenario represents a localized patch, but the uploaded photo was not inspected."
      },
      activeMoisture: {
        value: "unknown",
        confidence: "low",
        basis: "Mock mode cannot inspect visible wetness or active leaking."
      },
      surfaceMaterial: {
        value: "porous",
        confidence: "low",
        basis: "The simulated scenario represents a wall or ceiling surface."
      },
      specialHazard: {
        value: "unknown",
        confidence: "low",
        basis: "Mock mode cannot inspect HVAC or contaminated water involvement."
      }
    }
  },
  water_damage: {
    visibleObservations: [
      "A broad area of discoloration and staining is represented in this demo scenario.",
      "The pattern is treated as potentially associated with moisture damage."
    ],
    imageLimitations: [
      "Mock mode did not inspect the uploaded photo.",
      "The source and current moisture level require user confirmation."
    ],
    contextAssessments: {
      location: {
        value: "Wall or ceiling area",
        confidence: "low",
        basis: "Mock mode did not inspect the uploaded photo."
      },
      moistureInvolvement: {
        value: "possible",
        confidence: "low",
        basis: "The simulated scenario represents possible water damage."
      }
    },
    factorAssessments: {
      affectedArea: {
        value: "medium",
        confidence: "low",
        basis: "The demo represents broad staining without a measured scale."
      },
      activeMoisture: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated staining does not establish current wetness."
      },
      surfaceMaterial: {
        value: "porous",
        confidence: "low",
        basis: "The simulated scenario represents a wall or ceiling surface."
      },
      specialHazard: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated evidence does not establish HVAC or sewage involvement."
      }
    }
  },
  uncertain: {
    visibleObservations: [
      "The demo scenario represents an image with limited lighting or visual detail.",
      "No reliable material or extent estimate can be made from the simulated evidence."
    ],
    imageLimitations: [
      "Mock mode did not inspect the uploaded photo.",
      "A clearer, wider photo and user measurements would improve the record."
    ],
    contextAssessments: {
      location: {
        value: "Location not determined",
        confidence: "low",
        basis: "The simulated image lacks scene context."
      },
      moistureInvolvement: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated image lacks environmental context."
      }
    },
    factorAssessments: {
      affectedArea: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated image lacks a reliable scale."
      },
      activeMoisture: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated image cannot establish current wetness."
      },
      surfaceMaterial: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated image does not show enough material detail."
      },
      specialHazard: {
        value: "unknown",
        confidence: "low",
        basis: "The simulated image does not establish HVAC or sewage involvement."
      }
    }
  }
};

const factorJsonSchema = (values: readonly string[]) => ({
  type: "object",
  additionalProperties: false,
  required: ["value", "confidence", "basis"],
  properties: {
    value: { type: "string", enum: values },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    basis: { type: "string" }
  }
});

const evidenceJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "visibleObservations",
    "imageLimitations",
    "contextAssessments",
    "factorAssessments"
  ],
  properties: {
    visibleObservations: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: { type: "string" }
    },
    imageLimitations: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: { type: "string" }
    },
    contextAssessments: {
      type: "object",
      additionalProperties: false,
      required: ["location", "moistureInvolvement"],
      properties: {
        location: {
          type: "object",
          additionalProperties: false,
          required: ["value", "confidence", "basis"],
          properties: {
            value: { type: "string" },
            confidence: { type: "string", enum: ["low", "medium", "high"] },
            basis: { type: "string" }
          }
        },
        moistureInvolvement: factorJsonSchema([
          "likely",
          "possible",
          "not_apparent",
          "unknown"
        ])
      }
    },
    factorAssessments: {
      type: "object",
      additionalProperties: false,
      required: [
        "affectedArea",
        "activeMoisture",
        "surfaceMaterial",
        "specialHazard"
      ],
      properties: {
        affectedArea: factorJsonSchema([
          "tiny",
          "small",
          "medium",
          "large",
          "unknown"
        ]),
        activeMoisture: factorJsonSchema(["yes", "no", "unknown"]),
        surfaceMaterial: factorJsonSchema([
          "porous",
          "hard",
          "mixed",
          "unknown"
        ]),
        specialHazard: factorJsonSchema([
          "none",
          "hvac",
          "sewage",
          "both",
          "unknown"
        ])
      }
    }
  }
} as const;

const modelInstructions = `You are the visual evidence extractor inside a tenant mold incident triage harness.
Describe only visible, relevant evidence. Never identify a mold species, confirm that a substance is mold, diagnose health effects, declare a space safe, or recommend a legal conclusion.
Use cautious language and assess each requested factor independently.

For location, describe the room and affected surface as specifically as the photo supports, for example "Bathroom ceiling above the shower" or "Bedroom wall below the window." Do not include an apartment number or invent details outside the frame.
For moistureInvolvement, likely means the scene and visible pattern strongly suggest a moisture-related condition, such as widespread discoloration on a shower-area ceiling, staining below plumbing, or damage around a known wet area. possible means moisture is plausible but the visual/context evidence is weaker. not_apparent means the photo supports another context and shows no meaningful moisture indicators. unknown means scene context is insufficient. This is different from activeMoisture: likely moisture involvement may describe condensation, a past leak, or recurring humidity without proving the surface is wet right now.
For affectedArea, make a practical visual estimate rather than requiring an exact measurement: tiny = isolated coin-sized spots; small = a localized patch clearly well below roughly 3 by 3 feet; medium = around 3 by 3 feet or clearly too extensive to be a small localized patch; large = likely over 10 square feet, including widespread involvement across most of a normal wall or ceiling section. Use room features, tiles, fixtures, framing, and the type of surface as scale cues. Exact dimensions are not required. If extensive spotting covers most of a visible shower-area ceiling, do not return tiny, small, or unknown merely because no ruler is present; choose medium or large and lower confidence if the 10-square-foot boundary is uncertain. Use unknown only when the framing is too limited to distinguish localized from extensive involvement.
For activeMoisture, yes means current dripping, a visible leak, wet sheen, saturation, or another direct sign of present moisture. Old staining or discoloration alone is unknown. A photo usually cannot establish no.
For surfaceMaterial, classify the underlying affected material, not merely its paint or coating and not nearby tile, trim, or fixtures. porous includes drywall, gypsum board, plaster, ceiling tile, wood, carpet, fabric, and similar absorbent substrates. Painted drywall or painted plaster is still porous for this triage category. hard includes tile, metal, glass, plastic, concrete, and other genuinely nonporous or masonry surfaces. Do not use hard merely because drywall or plaster is painted, finished, or sealed. mixed means multiple affected substrate types.
For specialHazard, report HVAC, sewage, or both only when the affected area visibly involves that system or contaminated water. A photo usually cannot establish none.
Confidence must describe that individual factor. High means the category is directly supported; medium means it is a reasonable visual estimate that may not have exact measurements; low means the category is substantially uncertain.`;

function buildLiveRequest(input: AnalyzeInput) {
  return {
    model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
    reasoning: { effort: "low" as const },
    instructions: modelInstructions,
    input: [
      {
        role: "user" as const,
        content: [
          {
            type: "input_text" as const,
            text: `${
              input.location
                ? `Location supplied by tenant: ${input.location}.`
                : "The tenant did not supply a location; infer the room and affected surface when the photo supports it."
            } Extract visible observations, report context, and image limitations from these photos.`
          },
          ...input.images.map((image) => ({
            type: "input_image" as const,
            image_url: image.dataUrl,
            detail: "high" as const
          }))
        ]
      }
    ],
    text: {
      format: {
        type: "json_schema" as const,
        name: "mold_visual_evidence",
        strict: true,
        schema: evidenceJsonSchema
      },
      verbosity: "low" as const
    }
  };
}

function redactImageData(
  request: ReturnType<typeof buildLiveRequest>,
  images: UploadedImage[]
) {
  return {
    ...request,
    input: request.input.map((message) => ({
      ...message,
      content: message.content.map((item, index) =>
        item.type === "input_image"
          ? {
              ...item,
              image_url: `[image data omitted from debug view: ${images[index - 1]?.filename ?? "uploaded image"}]`
            }
          : item
      )
    }))
  };
}

export function normalizeVisualEvidence(evidence: VisualEvidence): VisualEvidence {
  const material = evidence.factorAssessments.surfaceMaterial;
  const porousSubstrate =
    /\b(drywall|gypsum(?: board)?|sheetrock|plaster|ceiling (?:board|tile)|carpet|fabric)\b/i;
  const materialContext = [
    material.basis,
    ...evidence.visibleObservations
  ].join(" ");

  if (material.value === "hard" && porousSubstrate.test(materialContext)) {
    return {
      ...evidence,
      factorAssessments: {
        ...evidence.factorAssessments,
        surfaceMaterial: {
          value: "porous",
          confidence: material.confidence,
          basis: `${material.basis} Painted or finished drywall, plaster, gypsum board, and ceiling tile are treated as porous substrates for this triage category.`
        }
      }
    };
  }

  return evidence;
}

async function analyzeLive(
  input: AnalyzeInput,
  includeDebug: boolean
): Promise<{ evidence: VisualEvidence; debug?: AiDebug }> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const request = buildLiveRequest(input);
  const response = await client.responses.create(request);
  const evidence = normalizeVisualEvidence(
    evidenceSchema.parse(JSON.parse(response.output_text))
  );

  return {
    evidence,
    debug: includeDebug
      ? {
          endpoint: "POST /v1/responses",
          request: redactImageData(request, input.images),
          response,
          note: "The request is exact except that base64 image bytes are replaced with filenames. API credentials are never included."
        }
      : undefined
  };
}

export function buildQuestionPlan(
  evidence: VisualEvidence,
  useLiveModel: boolean
): {
  prefilledAnswers: Partial<AssessmentAnswers>;
  contextEstimates: AnalyzeResponse["contextEstimates"];
  autoFilled: AnalyzeResponse["autoFilled"];
  questionIds: QuestionId[];
} {
  const prefilledAnswers: Partial<AssessmentAnswers> = {};
  const contextEstimates: AnalyzeResponse["contextEstimates"] = [];
  const autoFilled: AnalyzeResponse["autoFilled"] = [];

  if (useLiveModel) {
    const add = <K extends Exclude<QuestionId, "healthContext">>(
      questionId: K,
      value: AssessmentAnswers[K],
      confidence: "medium" | "high",
      basis: string
    ) => {
      prefilledAnswers[questionId] = value;
      autoFilled.push({
        questionId,
        value,
        confidence,
        basis
      });
    };

    const factors = evidence.factorAssessments;
    const context = evidence.contextAssessments;
    if (
      context.location.confidence !== "low" &&
      !/not determined|unknown/i.test(context.location.value)
    ) {
      contextEstimates.push({
        field: "location",
        value: context.location.value,
        confidence: context.location.confidence,
        basis: context.location.basis
      });
    }
    if (
      context.moistureInvolvement.confidence !== "low" &&
      context.moistureInvolvement.value !== "unknown"
    ) {
      contextEstimates.push({
        field: "moistureContext",
        value: context.moistureInvolvement.value,
        confidence: context.moistureInvolvement.confidence,
        basis: context.moistureInvolvement.basis
      });
    }
    if (
      factors.affectedArea.confidence !== "low" &&
      factors.affectedArea.value !== "unknown"
    ) {
      add(
        "affectedArea",
        factors.affectedArea.value,
        factors.affectedArea.confidence,
        factors.affectedArea.basis
      );
    }
    if (
      factors.activeMoisture.confidence !== "low" &&
      factors.activeMoisture.value === "yes"
    ) {
      add(
        "activeMoisture",
        "yes",
        factors.activeMoisture.confidence,
        factors.activeMoisture.basis
      );
    }
    if (
      factors.surfaceMaterial.confidence !== "low" &&
      factors.surfaceMaterial.value !== "unknown"
    ) {
      add(
        "surfaceMaterial",
        factors.surfaceMaterial.value,
        factors.surfaceMaterial.confidence,
        factors.surfaceMaterial.basis
      );
    }
    if (
      factors.specialHazard.confidence !== "low" &&
      factors.specialHazard.value !== "none" &&
      factors.specialHazard.value !== "unknown"
    ) {
      add(
        "specialHazard",
        factors.specialHazard.value,
        factors.specialHazard.confidence,
        factors.specialHazard.basis
      );
    }
  }

  return {
    prefilledAnswers,
    contextEstimates,
    autoFilled,
    questionIds: questionIds.filter(
      (questionId) => prefilledAnswers[questionId] === undefined
    )
  };
}

export async function analyzeImages(
  input: AnalyzeInput,
  useLiveModel: boolean,
  includeDebug = false
): Promise<AnalyzeResponse> {
  const liveResult = useLiveModel
    ? await analyzeLive(input, includeDebug)
    : undefined;
  const evidence = liveResult?.evidence ?? mockEvidence[input.mockScenario];
  const questionPlan = buildQuestionPlan(evidence, useLiveModel);

  return analyzeResponseSchema.parse({
    mode: useLiveModel ? "live" : "mock",
    evidence,
    ...questionPlan,
    debug: liveResult?.debug,
    trace: [
      {
        stage: "Image intake",
        status: "complete",
        detail: `${input.images.length} photo${input.images.length === 1 ? "" : "s"} received${input.location ? ` for ${input.location}` : ""}.`
      },
      {
        stage: useLiveModel ? "OpenAI visual analysis" : "Mock visual analysis",
        status: useLiveModel ? "complete" : "warning",
        detail: useLiveModel
          ? "Extracted bounded visual evidence with structured output."
          : "Demo evidence loaded. The uploaded image was not inspected."
      },
      {
        stage: "Missing evidence check",
        status: "complete",
        detail:
          questionPlan.autoFilled.length > 0
            ? `Photo evidence filled ${questionPlan.autoFilled.length} reasonably confident factor${questionPlan.autoFilled.length === 1 ? "" : "s"}; requesting ${questionPlan.questionIds.length} unresolved factor${questionPlan.questionIds.length === 1 ? "" : "s"}.`
            : "Requested the facts that visual analysis could not estimate with reasonable confidence."
      }
    ]
  });
}
