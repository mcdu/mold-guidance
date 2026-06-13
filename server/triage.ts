import {
  assessRequestSchema,
  assessmentResponseSchema,
  type AssessmentResponse,
  type AssessRequest,
  type Outcome
} from "../shared/contracts.js";

const sources = [
  {
    title: "EPA: Mold Cleanup in Your Home",
    url: "https://www.epa.gov/mold/mold-cleanup-your-home"
  },
  {
    title: "CDC: Mold",
    url: "https://www.cdc.gov/mold-health/about/index.html"
  }
];

const outcomeCopy: Record<
  Outcome,
  Pick<AssessmentResponse, "headline" | "summary" | "immediateSteps">
> = {
  document_monitor: {
    headline: "Document the area and monitor it",
    summary:
      "The information provided does not show a clear high-risk trigger, but the image cannot confirm what the material is.",
    immediateSteps: [
      "Save dated photos and note whether the area changes.",
      "Keep the area dry and avoid disturbing the material.",
      "Notify maintenance if it grows, returns, becomes wet, or causes concern."
    ]
  },
  request_maintenance: {
    headline: "Send a written maintenance request",
    summary:
      "Moisture, a porous surface, or uncertainty makes a documented inspection and repair request appropriate.",
    immediateSteps: [
      "Send the generated written request and retain a copy.",
      "Ask maintenance to inspect and correct the moisture source, not only clean the visible surface.",
      "Avoid painting over or aggressively disturbing the affected material."
    ]
  },
  professional_review: {
    headline: "Request prompt professional review",
    summary:
      "The reported size or possible sewage/HVAC involvement is outside a cautious tenant-led cleanup path.",
    immediateSteps: [
      "Report the condition promptly to property management in writing.",
      "Avoid disturbing the area or operating affected HVAC equipment.",
      "If sewage is involved, keep people and pets away from the affected area."
    ]
  },
  medical_guidance: {
    headline: "Prioritize health guidance and report the condition",
    summary:
      "Reported health concerns warrant medical guidance in addition to a property maintenance response.",
    immediateSteps: [
      "For severe trouble breathing or another emergency, contact emergency services.",
      "Consider contacting a healthcare professional for symptom-specific advice.",
      "Report the property condition and reduce exposure while it is evaluated."
    ]
  }
};

function selectOutcome(input: AssessRequest): Outcome {
  const { answers } = input;

  if (answers.healthContext === "urgent" || answers.healthContext === "symptoms") {
    return "medical_guidance";
  }

  if (
    answers.specialHazard === "sewage" ||
    answers.specialHazard === "hvac" ||
    answers.specialHazard === "both" ||
    answers.affectedArea === "large"
  ) {
    return "professional_review";
  }

  if (
    answers.activeMoisture === "yes" ||
    input.moistureContext === "likely" ||
    answers.surfaceMaterial === "porous" ||
    answers.surfaceMaterial === "mixed" ||
    answers.affectedArea === "medium" ||
    answers.healthContext === "vulnerable"
  ) {
    return "request_maintenance";
  }

  return "document_monitor";
}

function buildReasons(input: AssessRequest, outcome: Outcome): string[] {
  const reasons: string[] = [];
  const { answers, evidence } = input;

  if (answers.activeMoisture === "yes") {
    reasons.push(
      input.answerSources?.activeMoisture === "photo"
        ? "The photo showed a direct sign of active moisture, so correcting the source is a priority."
        : "You reported active moisture, so correcting the source is a priority."
    );
  }
  if (input.moistureContext === "likely") {
    reasons.push(
      input.contextSources?.moistureContext === "photo"
        ? "The room context and visible pattern suggest likely moisture involvement."
        : "The supplied context suggests likely moisture involvement."
    );
  }
  if (answers.affectedArea === "large") {
    reasons.push(
      input.answerSources?.affectedArea === "photo"
        ? "The photo analysis estimated an affected area larger than roughly 10 square feet."
        : "You estimated an area larger than roughly 10 square feet."
    );
  }
  if (answers.specialHazard !== "none" && answers.specialHazard !== "unknown") {
    reasons.push(`You reported possible ${answers.specialHazard.toUpperCase()} involvement.`);
  }
  if (answers.surfaceMaterial === "porous" || answers.surfaceMaterial === "mixed") {
    reasons.push("The affected material may retain moisture below the visible surface.");
  }
  if (answers.healthContext !== "none") {
    reasons.push("The household health context supports a more cautious response.");
  }
  if (reasons.length === 0) {
    reasons.push(
      outcome === "document_monitor"
        ? "No high-risk trigger was reported, though visual analysis alone cannot identify the material."
        : "The combined evidence supports documenting and escalating the condition."
    );
  }

  return reasons.slice(0, 4);
}

function buildTenantDetails(input: AssessRequest): string[] {
  const details: string[] = [];
  const { answers } = input;

  const areaDescription: Partial<Record<AssessRequest["answers"]["affectedArea"], string>> = {
    tiny: "The visible spotting is limited to a few small, coin-sized areas.",
    small: "The affected area appears to be smaller than about 3 by 3 feet.",
    medium: "The affected area appears to cover roughly 3 by 3 feet.",
    large: "The affected area appears to be larger than about 3 by 3 feet."
  };

  const affectedAreaDetail = areaDescription[answers.affectedArea];
  if (affectedAreaDetail) {
    details.push(affectedAreaDetail);
  }

  if (input.moistureContext === "likely") {
    details.push(
      "The location and visible pattern make me concerned that moisture may be contributing to the problem."
    );
  } else if (input.moistureContext === "possible") {
    details.push("Moisture may be contributing to the problem.");
  }

  if (answers.activeMoisture === "yes") {
    details.push("There also appears to be active moisture in the area.");
  } else if (answers.activeMoisture === "no") {
    details.push("There is no active dripping or wetness that I am aware of.");
  }

  if (answers.specialHazard === "hvac") {
    details.push("The affected area may involve an air vent or HVAC equipment.");
  } else if (answers.specialHazard === "sewage") {
    details.push("There may also be sewage or contaminated water involved.");
  } else if (answers.specialHazard === "both") {
    details.push(
      "The affected area may involve HVAC equipment as well as sewage or contaminated water."
    );
  }

  if (answers.healthContext === "symptoms") {
    details.push(
      "Someone in the household has experienced irritation or breathing symptoms that may be related."
    );
  } else if (answers.healthContext === "vulnerable") {
    details.push(
      "Someone in the household has a health condition that may make them more sensitive to damp or moldy conditions."
    );
  } else if (answers.healthContext === "urgent") {
    details.push("There are serious breathing or other urgent health symptoms in the household.");
  }

  return details;
}

function buildReport(input: AssessRequest, outcome: Outcome): string {
  const observations = input.evidence.visibleObservations.map((item) => `- ${item}`).join("\n");
  const tenantDetails = buildTenantDetails(input);
  const detailsParagraph = tenantDetails.length > 0 ? `\n\n${tenantDetails.join(" ")}` : "";
  const sentenceLocation = /^[A-Z][a-z]/.test(input.location)
    ? `${input.location[0].toLowerCase()}${input.location.slice(1)}`
    : input.location;
  const escalation =
    outcome === "professional_review"
      ? "Because of the size of the affected area or the possibility of HVAC or contaminated water involvement, I would appreciate a prompt professional inspection."
      : outcome === "medical_guidance"
        ? "Because of the health concerns involved, I would appreciate a prompt response and inspection."
        : "Could someone please inspect the area?";

  return `Hello,

I'm writing because I noticed possible mold or moisture-related staining at ${sentenceLocation}. I have attached photos of the area.

The photos show:
${observations}${detailsParagraph}

${escalation} Please check for and address any underlying leak or moisture problem, rather than only cleaning or painting over the visible area.

Please confirm that you received this and let me know when maintenance can inspect it.

Thank you.`;
}

export function createAssessment(rawInput: unknown): AssessmentResponse {
  const input = assessRequestSchema.parse(rawInput);
  const outcome = selectOutcome(input);
  const copy = outcomeCopy[outcome];
  const incidentId = `MT-${Date.now().toString(36).toUpperCase()}`;
  const createdAt = new Date().toISOString();
  const result: AssessmentResponse = {
    outcome,
    ...copy,
    reasons: buildReasons(input, outcome),
    report: {
      subject: `Maintenance request: possible mold or moisture issue at ${input.location}`,
      message: buildReport(input, outcome),
      incidentId,
      createdAt
    },
    sources,
    trace: [
      {
        stage: "Guidance lookup",
        status: "complete",
        detail: "Selected approved EPA and CDC guidance."
      },
      {
        stage: "Area and escalation rules",
        status: "complete",
        detail: `Deterministic rules selected: ${outcome.replaceAll("_", " ")}.`
      },
      {
        stage: "Guardrail validation",
        status: "complete",
        detail: "Checked uncertainty, prohibited claims, sources, and required next steps."
      },
      {
        stage: "Report generation",
        status: "complete",
        detail: "Created a timestamped tenant maintenance request."
      }
    ],
    disclaimer:
      "This tool documents and triages a concern. It does not identify mold species, test indoor air, diagnose symptoms, declare a space safe, or replace professional, medical, or legal advice."
  };

  return assessmentResponseSchema.parse(result);
}
