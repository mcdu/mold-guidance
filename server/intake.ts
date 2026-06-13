import OpenAI from "openai";
import {
  intakePhotoSchema,
  intakeResponseSchema,
  type AiDebug,
  type IntakePhoto,
  type IntakeResponse
} from "../shared/contracts.js";
import type { UploadedImage } from "./analyze.js";

const intakeJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "sameAffectedArea",
    "sameAreaConfidence",
    "areaCount",
    "photos"
  ],
  properties: {
    sameAffectedArea: { type: "boolean" },
    sameAreaConfidence: {
      type: "string",
      enum: ["low", "medium", "high"]
    },
    areaCount: { type: "integer", minimum: 1, maximum: 5 },
    photos: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "photoId",
          "humanContent",
          "humanContentConfidence",
          "usability",
          "usabilityConfidence",
          "issues",
          "areaGroup",
          "location",
          "areaConfidence",
          "basis"
        ],
        properties: {
          photoId: { type: "string" },
          humanContent: {
            type: "string",
            enum: [
              "none",
              "incidental_body_part",
              "person_visible",
              "sensitive_body_content"
            ]
          },
          humanContentConfidence: {
            type: "string",
            enum: ["low", "medium", "high"]
          },
          usability: {
            type: "string",
            enum: ["usable", "unusable"]
          },
          usabilityConfidence: {
            type: "string",
            enum: ["low", "medium", "high"]
          },
          issues: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "face_visible",
                "person_prominent",
                "sensitive_body_content",
                "unreadable",
                "unrelated",
                "screenshot_or_document",
                "personal_information"
              ]
            }
          },
          areaGroup: { type: "string" },
          location: { type: "string" },
          areaConfidence: {
            type: "string",
            enum: ["low", "medium", "high"]
          },
          basis: { type: "string" }
        }
      }
    }
  }
} as const;

const intakeInstructions = `You are the photo intake screener for a tenant property-condition documentation tool.
Review every supplied photo independently, then compare them with each other.

Privacy:
- Classify visible human content by privacy relevance, not merely by whether any skin or body part appears.
- Never identify a person or infer identity, demographics, health, emotion, or other personal traits.
- Use humanContent=none when no human content is visible.
- Use humanContent=incidental_body_part for an isolated finger, hand, wrist, forearm, arm, foot, or lower leg that is only pointing to, lifting, measuring, or holding part of the property condition. This category is acceptable. Do not add a privacy issue merely for an incidental body part, and do not make the photo unusable for that reason. A photo like a hand lifting damaged flooring should normally be incidental_body_part.
- Use humanContent=person_visible when a face, head, torso, full or mostly full person, or recognizable reflection is visible. Add face_visible when any face is visible. Add person_prominent when a person is a meaningful subject of the image rather than just an isolated limb at the edge.
- Use humanContent=sensitive_body_content when intimate body parts, explicit nudity, or similarly sensitive human content is visible, and add sensitive_body_content to issues.
- Add personal_information only for readable or clearly recognizable private information such as a person's name with contact details, mail, an ID, account information, a private screen, or another identifying document. Ordinary product labels are not personal information.

Usability:
- Mark a photo unusable only when it cannot meaningfully document a property condition, such as a severely unreadable image, unrelated content, or a screenshot/document instead of the physical area.
- A dark or imperfect photo can remain usable if the affected property area is still understandable.
- Privacy classification and property-condition usability are separate. A photo may clearly document the property while still requiring privacy review.

Grouping:
- Assign photos showing the same general affected area to the same areaGroup, even when taken from different distances or angles.
- Separate genuinely different rooms, structures, or unrelated affected surfaces into different groups.
- Give each group a stable label such as area-1, area-2.
- Provide a short location description for each photo when possible.
- sameAffectedArea should be true only when all usable photos appear to document one general affected area.

Return exactly one result for each labeled photo ID.`;

function buildIntakeRequest(images: UploadedImage[]) {
  return {
    model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
    reasoning: { effort: "low" as const },
    instructions: intakeInstructions,
    input: [
      {
        role: "user" as const,
        content: images.flatMap((image, index) => [
          {
            type: "input_text" as const,
            text: `Photo ID: photo-${index + 1}. Filename: ${image.filename}.`
          },
          {
            type: "input_image" as const,
            image_url: image.dataUrl,
            detail: "high" as const
          }
        ])
      }
    ],
    text: {
      format: {
        type: "json_schema" as const,
        name: "mold_photo_intake",
        strict: true,
        schema: intakeJsonSchema
      },
      verbosity: "low" as const
    }
  };
}

function redactIntakeRequest(
  request: ReturnType<typeof buildIntakeRequest>,
  images: UploadedImage[]
) {
  let imageIndex = 0;
  return {
    ...request,
    input: request.input.map((message) => ({
      ...message,
      content: message.content.map((item) => {
        if (item.type !== "input_image") return item;
        const filename = images[imageIndex]?.filename ?? "uploaded image";
        imageIndex += 1;
        return {
          ...item,
          image_url: `[image data omitted from debug view: ${filename}]`
        };
      })
    }))
  };
}

function isPrivacyFlag(photo: IntakePhoto) {
  return (
    photo.humanContent === "person_visible" ||
    photo.humanContent === "sensitive_body_content" ||
    photo.issues.includes("face_visible") ||
    photo.issues.includes("person_prominent") ||
    photo.issues.includes("sensitive_body_content") ||
    photo.issues.includes("personal_information")
  );
}

function isUnusableFlag(photo: IntakePhoto) {
  return (
    photo.usability === "unusable" ||
    photo.issues.includes("unreadable") ||
    photo.issues.includes("unrelated") ||
    photo.issues.includes("screenshot_or_document")
  );
}

export function buildIntakeResult(
  rawPhotos: IntakePhoto[],
  expectedPhotoIds: string[],
  sameAffectedArea: boolean,
  sameAreaConfidence: "low" | "medium" | "high",
  debug?: AiDebug
): IntakeResponse {
  const photosById = new Map(rawPhotos.map((photo) => [photo.photoId, photo]));
  const photos = expectedPhotoIds.map((photoId) => {
    const photo = photosById.get(photoId);
    if (!photo) {
      throw new Error(`Intake result omitted ${photoId}.`);
    }
    return intakePhotoSchema.parse(photo);
  });

  const usableForGrouping = photos.filter(
    (photo) => photo.usability === "usable" && photo.areaGroup.trim()
  );
  const groupMap = new Map<string, IntakePhoto[]>();
  for (const photo of usableForGrouping) {
    const groupId = photo.areaGroup.trim();
    groupMap.set(groupId, [...(groupMap.get(groupId) ?? []), photo]);
  }
  const groups = [...groupMap.entries()].map(([groupId, groupPhotos]) => ({
    groupId,
    label:
      groupPhotos.find((photo) => photo.location.trim())?.location ||
      `Affected area ${groupId}`,
    photoIds: groupPhotos.map((photo) => photo.photoId)
  }));

  const reviewReasons: IntakeResponse["reviewReasons"] = [];
  if (photos.some(isPrivacyFlag)) reviewReasons.push("person_or_privacy");
  if (photos.some(isUnusableFlag)) reviewReasons.push("unusable_photo");
  if (!sameAffectedArea || groups.length > 1) reviewReasons.push("multiple_areas");

  return intakeResponseSchema.parse({
    photos,
    groups,
    sameAffectedArea: sameAffectedArea && groups.length <= 1,
    sameAreaConfidence,
    requiresReview: reviewReasons.length > 0,
    reviewReasons,
    debug
  });
}

export async function screenPhotoIntake(
  images: UploadedImage[],
  includeDebug = false
): Promise<IntakeResponse> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const request = buildIntakeRequest(images);
  const response = await client.responses.create(request);
  const parsed = JSON.parse(response.output_text) as {
    photos: IntakePhoto[];
    sameAffectedArea: boolean;
    sameAreaConfidence: "low" | "medium" | "high";
  };
  const debug: AiDebug | undefined = includeDebug
    ? {
        endpoint: "POST /v1/responses",
        request: redactIntakeRequest(request, images),
        response,
        note: "Photo intake request. Base64 image bytes and API credentials are omitted."
      }
    : undefined;

  return buildIntakeResult(
    parsed.photos,
    images.map((_, index) => `photo-${index + 1}`),
    parsed.sameAffectedArea,
    parsed.sameAreaConfidence,
    debug
  );
}
