# MoldNote

MoldNote is a mobile-friendly agent harness prototype for apartment tenants who
want to document a possible moisture or mold concern.

It guides tenants through documenting a mold or moisture situation and deciding
what to ask maintenance or remediation professionals to inspect.

Each incident accepts up to five photos of the same affected area. Different
rooms or locations should be documented as separate incidents.

It does more than caption a photo:

- extracts bounded visual observations with one multimodal model;
- auto-fills reasonably confident visual facts and asks only for unresolved details;
- applies deterministic escalation rules;
- validates the result against explicit safety guardrails;
- produces a timestamped, landlord-ready maintenance request; and
- exposes a user-facing activity trace.

The app never identifies mold species, declares a space safe, or substitutes
for professional, medical, or legal advice.

## Run locally

This project requires Node.js 20 or newer.

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

The app starts in clearly labeled mock mode and works without an API key.

## Enable live image analysis

1. Create an API key at <https://platform.openai.com/api-keys>.
2. Add API billing or credits at
   <https://platform.openai.com/settings/organization/billing/overview>.
3. Put the key in the server-only `.env` file:

```env
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-5.4-mini
```

Never put the key in frontend code or commit `.env`.

### Inspect the OpenAI call

After a Live AI analysis in `npm run dev`, expand **OpenAI API debug** below
the harness trace. It shows the request settings and prompt, attachment
thumbnails, and the raw Responses API object including token usage.

Base64 image bytes and the API key are never included. The panel is disabled
in production unless `AI_DEBUG=true` is explicitly set; do not enable it on a
public deployment.

## Commands

```bash
npm run dev
npm test
npm run typecheck
npm run build
npm start
```

`npm start` serves the production frontend and API on port `3001` after a
successful build.

## Harness loop

```text
photo intake
  -> per-photo privacy, usability, and area-group screening
  -> bounded visual extraction
  -> missing-evidence questions
  -> approved guidance + deterministic rules
  -> guardrail validation
  -> report and trace
```

Mock mode simulates only the visual extraction stage. The interview, rules,
guardrails, report generation, and trace are the real application code.

Live mode uses two model calls. The first screens and groups each photo. When
all photos are usable and show one area, the app moves directly into visual
analysis without showing another step. A review screen appears only for a
possible identifying/privacy issue, an unusable photo, or multiple detected
areas. Incidental fingers, hands, or arms used to point to or expose damage are
allowed and do not interrupt the normal flow.

Live analysis independently estimates location, likely moisture involvement,
area, active moisture, affected material, and special hazards. Each inferred
field can be corrected individually. Likely moisture involvement is kept
separate from active moisture: a bathroom or shower context can support the
former without claiming that the surface is currently wet. Household health
context is always supplied by the tenant.

Material classification follows the affected substrate: painted drywall or
plaster remains in the porous category, while tile, metal, glass, plastic, and
concrete are treated as hard surfaces.
