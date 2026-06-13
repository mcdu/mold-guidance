import { describe, expect, it } from "vitest";
import type { IntakePhoto } from "../shared/contracts.js";
import { buildIntakeResult } from "./intake.js";

const photo = (
  photoId: string,
  overrides: Partial<IntakePhoto> = {}
): IntakePhoto => ({
  photoId,
  humanContent: "none",
  humanContentConfidence: "high",
  usability: "usable",
  usabilityConfidence: "high",
  issues: [],
  areaGroup: "area-1",
  location: "Bathroom ceiling above the shower",
  areaConfidence: "high",
  basis: "The image clearly shows the same shower ceiling.",
  ...overrides
});

describe("photo intake routing", () => {
  it("continues silently when all photos are usable and show one area", () => {
    const result = buildIntakeResult(
      [photo("photo-1"), photo("photo-2")],
      ["photo-1", "photo-2"],
      true,
      "high"
    );

    expect(result.requiresReview).toBe(false);
    expect(result.reviewReasons).toEqual([]);
    expect(result.groups).toEqual([
      {
        groupId: "area-1",
        label: "Bathroom ceiling above the shower",
        photoIds: ["photo-1", "photo-2"]
      }
    ]);
  });

  it("allows an incidental hand or arm without interrupting the flow", () => {
    const result = buildIntakeResult(
      [
        photo("photo-1"),
        photo("photo-2", {
          humanContent: "incidental_body_part",
          humanContentConfidence: "high",
          basis: "A hand lifts the damaged flooring while the affected area remains clear."
        })
      ],
      ["photo-1", "photo-2"],
      true,
      "high"
    );

    expect(result.requiresReview).toBe(false);
    expect(result.reviewReasons).not.toContain("person_or_privacy");
  });

  it("requires review when a recognizable person or face is visible", () => {
    const result = buildIntakeResult(
      [
        photo("photo-1"),
        photo("photo-2", {
          humanContent: "person_visible",
          humanContentConfidence: "high",
          issues: ["face_visible", "person_prominent"]
        })
      ],
      ["photo-1", "photo-2"],
      true,
      "high"
    );

    expect(result.requiresReview).toBe(true);
    expect(result.reviewReasons).toContain("person_or_privacy");
  });

  it("requires review and preserves groups for different affected areas", () => {
    const result = buildIntakeResult(
      [
        photo("photo-1"),
        photo("photo-2", {
          areaGroup: "area-2",
          location: "Parking garage concrete wall",
          basis: "The photo shows a separate parking structure."
        })
      ],
      ["photo-1", "photo-2"],
      false,
      "high"
    );

    expect(result.requiresReview).toBe(true);
    expect(result.reviewReasons).toContain("multiple_areas");
    expect(result.groups).toHaveLength(2);
    expect(result.groups[1]?.label).toBe("Parking garage concrete wall");
  });

  it("fails closed when the model omits a labeled photo", () => {
    expect(() =>
      buildIntakeResult(
        [photo("photo-1")],
        ["photo-1", "photo-2"],
        true,
        "high"
      )
    ).toThrow("Intake result omitted photo-2");
  });
});
