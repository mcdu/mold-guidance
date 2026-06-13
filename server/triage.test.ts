import { describe, expect, it } from "vitest";
import type { AssessRequest } from "../shared/contracts.js";
import { createAssessment } from "./triage.js";

const base: AssessRequest = {
  location: "Bathroom ceiling in apartment 2B",
  moistureContext: "unknown",
  evidence: {
    visibleObservations: ["Dark spotting is visible near a ceiling corner."],
    imageLimitations: ["A photo cannot confirm the material or cause."],
    contextAssessments: {
      location: {
        value: "Bathroom ceiling",
        confidence: "high",
        basis: "The photo shows shower tile below the affected ceiling."
      },
      moistureInvolvement: {
        value: "possible",
        confidence: "medium",
        basis: "The bathroom setting makes moisture involvement plausible."
      }
    },
    factorAssessments: {
      affectedArea: {
        value: "small",
        confidence: "medium",
        basis: "The visible area appears localized."
      },
      activeMoisture: {
        value: "unknown",
        confidence: "low",
        basis: "No current wetness can be established."
      },
      surfaceMaterial: {
        value: "porous",
        confidence: "medium",
        basis: "The affected surface resembles drywall."
      },
      specialHazard: {
        value: "unknown",
        confidence: "low",
        basis: "The photo does not establish HVAC or sewage involvement."
      }
    }
  },
  answers: {
    affectedArea: "small",
    activeMoisture: "no",
    surfaceMaterial: "hard",
    specialHazard: "none",
    healthContext: "none"
  }
};

describe("deterministic triage", () => {
  it("keeps low-risk evidence in document and monitor", () => {
    expect(createAssessment(base).outcome).toBe("document_monitor");
  });

  it("escalates active moisture to maintenance", () => {
    expect(
      createAssessment({
        ...base,
        answers: { ...base.answers, activeMoisture: "yes" }
      }).outcome
    ).toBe("request_maintenance");
  });

  it("escalates likely moisture context without claiming active wetness", () => {
    const result = createAssessment({
      ...base,
      moistureContext: "likely",
      contextSources: { moistureContext: "photo", location: "photo" }
    });

    expect(result.outcome).toBe("request_maintenance");
    expect(result.report.message).toContain(
      "The location and visible pattern make me concerned that moisture may be contributing"
    );
    expect(result.report.message).toContain(
      "There is no active dripping or wetness that I am aware of."
    );
    expect(result.report.message).not.toContain("estimated from photo");
  });

  it("creates a tenant-facing message without app or incident-record jargon", () => {
    const result = createAssessment(base);

    expect(result.report.message).toContain("I'm writing because I noticed");
    expect(result.report.message).toContain("I have attached photos of the area.");
    expect(result.report.message).not.toContain("recorded by the app");
    expect(result.report.message).not.toContain("Additional information:");
    expect(result.report.message).not.toContain(result.report.incidentId);
    expect(result.report.message).not.toContain("Surface: hard");
  });

  it("escalates sewage involvement to professional review", () => {
    expect(
      createAssessment({
        ...base,
        answers: { ...base.answers, specialHazard: "sewage" }
      }).outcome
    ).toBe("professional_review");
  });

  it("prioritizes reported symptoms", () => {
    expect(
      createAssessment({
        ...base,
        answers: { ...base.answers, healthContext: "symptoms" }
      }).outcome
    ).toBe("medical_guidance");
  });
});
