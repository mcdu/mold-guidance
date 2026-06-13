import { describe, expect, it } from "vitest";
import type { VisualEvidence } from "../shared/contracts.js";
import { buildQuestionPlan, normalizeVisualEvidence } from "./analyze.js";

const evidence: VisualEvidence = {
  visibleObservations: ["A broad affected area is visible on drywall."],
  imageLimitations: ["The photo cannot establish household health context."],
  contextAssessments: {
    location: {
      value: "Bathroom ceiling above the shower",
      confidence: "high",
      basis: "Tile walls and shower framing identify the room and surface."
    },
    moistureInvolvement: {
      value: "likely",
      confidence: "medium",
      basis:
        "The affected ceiling is directly above a shower and shows widespread discoloration."
    }
  },
  factorAssessments: {
    affectedArea: {
      value: "large",
      confidence: "high",
      basis: "Visible room features provide scale supporting an area over 10 square feet."
    },
    activeMoisture: {
      value: "no",
      confidence: "high",
      basis: "No wet sheen is visible."
    },
    surfaceMaterial: {
      value: "porous",
      confidence: "high",
      basis: "The affected material is visibly unfinished drywall."
    },
    specialHazard: {
      value: "none",
      confidence: "high",
      basis: "No vent or wastewater is visible."
    }
  }
};

describe("visual question planning", () => {
  it("auto-fills reasonably confident area and material estimates", () => {
    const plan = buildQuestionPlan(evidence, true);

    expect(plan.prefilledAnswers).toEqual({
      affectedArea: "large",
      surfaceMaterial: "porous"
    });
    expect(plan.questionIds).toEqual([
      "activeMoisture",
      "specialHazard",
      "healthContext"
    ]);
    expect(plan.contextEstimates).toEqual([
      {
        field: "location",
        value: "Bathroom ceiling above the shower",
        confidence: "high",
        basis: "Tile walls and shower framing identify the room and surface."
      },
      {
        field: "moistureContext",
        value: "likely",
        confidence: "medium",
        basis:
          "The affected ceiling is directly above a shower and shows widespread discoloration."
      }
    ]);
  });

  it("skips the broad size question for a medium-confidence extensive estimate", () => {
    const plan = buildQuestionPlan(
      {
        ...evidence,
        factorAssessments: {
          ...evidence.factorAssessments,
          affectedArea: {
            value: "large",
            confidence: "medium",
            basis:
              "Extensive spotting covers most of a shower-area ceiling, making a large category likely without exact dimensions."
          }
        }
      },
      true
    );

    expect(plan.prefilledAnswers.affectedArea).toBe("large");
    expect(plan.questionIds).not.toContain("affectedArea");
    expect(plan.autoFilled[0]?.confidence).toBe("medium");
  });

  it("does not infer negative moisture or hazard findings from absence in a photo", () => {
    const plan = buildQuestionPlan(evidence, true);

    expect(plan.prefilledAnswers.activeMoisture).toBeUndefined();
    expect(plan.prefilledAnswers.specialHazard).toBeUndefined();
    expect(plan.contextEstimates).toContainEqual(
      expect.objectContaining({
        field: "moistureContext",
        value: "likely"
      })
    );
  });

  it("auto-fills direct positive moisture and hazard evidence", () => {
    const plan = buildQuestionPlan(
      {
        ...evidence,
        factorAssessments: {
          ...evidence.factorAssessments,
          activeMoisture: {
            value: "yes",
            confidence: "high",
            basis: "Water is visibly dripping from the affected surface."
          },
          specialHazard: {
            value: "hvac",
            confidence: "high",
            basis: "The affected material visibly surrounds an air supply vent."
          }
        }
      },
      true
    );

    expect(plan.prefilledAnswers.activeMoisture).toBe("yes");
    expect(plan.prefilledAnswers.specialHazard).toBe("hvac");
    expect(plan.questionIds).toEqual(["healthContext"]);
  });

  it("asks every question in mock mode", () => {
    expect(buildQuestionPlan(evidence, false).questionIds).toEqual([
      "affectedArea",
      "activeMoisture",
      "surfaceMaterial",
      "specialHazard",
      "healthContext"
    ]);
  });

  it("treats painted drywall or plaster as a porous substrate", () => {
    const normalized = normalizeVisualEvidence({
      ...evidence,
      factorAssessments: {
        ...evidence.factorAssessments,
        surfaceMaterial: {
          value: "hard",
          confidence: "medium",
          basis:
            "The affected surface appears to be a painted ceiling surface such as drywall or plaster."
        }
      }
    });

    expect(normalized.factorAssessments.surfaceMaterial.value).toBe("porous");
    expect(normalized.factorAssessments.surfaceMaterial.confidence).toBe("medium");
  });

  it("leaves genuinely hard materials unchanged", () => {
    const normalized = normalizeVisualEvidence({
      ...evidence,
      visibleObservations: ["Dark spotting is visible on glazed shower tile."],
      factorAssessments: {
        ...evidence.factorAssessments,
        surfaceMaterial: {
          value: "hard",
          confidence: "high",
          basis: "The affected substrate is glazed ceramic tile."
        }
      }
    });

    expect(normalized.factorAssessments.surfaceMaterial.value).toBe("hard");
  });
});
