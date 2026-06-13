import path from "node:path";
import dotenv from "dotenv";
import Fastify, { type FastifyRequest } from "fastify";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { analyzeImages, type UploadedImage } from "./analyze.js";
import { screenPhotoIntake } from "./intake.js";
import { createAssessment } from "./triage.js";

dotenv.config();

const app = Fastify({
  logger: true,
  bodyLimit: 30 * 1024 * 1024
});

await app.register(multipart, {
  limits: {
    files: 5,
    fileSize: 5 * 1024 * 1024,
    fields: 10
  }
});

app.get("/api/health", async () => ({
  ok: true,
  mode: process.env.OPENAI_API_KEY ? "live-available" : "mock-only"
}));

async function readPhotoParts(request: FastifyRequest) {
  const fields: Record<string, string> = {};
  const images: UploadedImage[] = [];

  for await (const part of request.parts()) {
    if (part.type === "file") {
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(part.mimetype)) {
        throw new Error("Only JPEG, PNG, WEBP, or GIF images are supported.");
      }
      const buffer = await part.toBuffer();
      images.push({
        filename: part.filename,
        dataUrl: `data:${part.mimetype};base64,${buffer.toString("base64")}`
      });
    } else {
      fields[part.fieldname] = String(part.value);
    }
  }
  return { fields, images };
}

app.post("/api/intake", async (request, reply) => {
  try {
    const { images } = await readPhotoParts(request);
    if (images.length === 0) {
      return reply.code(400).send({ error: "Add at least one photo." });
    }
    if (!process.env.OPENAI_API_KEY) {
      return reply.code(503).send({
        error: "Live analysis is not configured. Add OPENAI_API_KEY or switch to mock mode."
      });
    }
    return await screenPhotoIntake(
      images,
      process.env.NODE_ENV === "development" || process.env.AI_DEBUG === "true"
    );
  } catch (error) {
    request.log.error(error);
    return reply.code(502).send({
      error:
        error instanceof Error
          ? `Photo intake failed: ${error.message}`
          : "Photo intake failed."
    });
  }
});

app.post("/api/analyze", async (request, reply) => {
  try {
    const { fields, images } = await readPhotoParts(request);
    if (images.length === 0) {
      return reply.code(400).send({ error: "Add at least one photo." });
    }
    const requestedLive = fields.mode === "live";
    if (requestedLive && !process.env.OPENAI_API_KEY) {
      return reply.code(503).send({
        error: "Live analysis is not configured. Add OPENAI_API_KEY or switch to mock mode."
      });
    }
    return await analyzeImages(
      {
        images,
        location: fields.location?.trim() ?? "",
        mockScenario:
          fields.mockScenario === "water_damage" || fields.mockScenario === "uncertain"
            ? fields.mockScenario
            : "small_patch"
      },
      requestedLive,
      process.env.NODE_ENV === "development" || process.env.AI_DEBUG === "true"
    );
  } catch (error) {
    request.log.error(error);
    return reply.code(502).send({
      error:
        error instanceof Error
          ? `Image analysis failed: ${error.message}`
          : "Image analysis failed."
    });
  }
});

app.post("/api/assess", async (request, reply) => {
  try {
    return createAssessment(request.body);
  } catch (error) {
    request.log.warn(error);
    return reply.code(400).send({
      error: error instanceof Error ? error.message : "Invalid assessment input."
    });
  }
});

const clientDist = path.resolve(process.cwd(), "dist");

if (process.env.NODE_ENV === "production") {
  await app.register(fastifyStatic, {
    root: clientDist
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "Not found" });
    }
    return reply.sendFile("index.html");
  });
}

const port = Number(process.env.PORT || 3001);
await app.listen({ host: "0.0.0.0", port });
