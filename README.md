# LetGo — Give more. Waste less.

**Including your time.**

LetGo is a mobile-first, hyperlocal giveaway prototype designed to make giving something away almost as easy as throwing it away.

[Watch the 2:51 hackathon demo](https://youtube.com/shorts/NAlD8PQ7xQA) · [Live prototype](https://letgo-ashy.vercel.app/) · [Submission checklist](https://github.com/cefs99/letgo/issues/20)

## Why LetGo?

I regularly give household items away on Craigslist. Creating listings and exchanging emails for items with no resale value takes time. Useful things can end up discarded simply because giving them away is inconvenient.

LetGo removes manual listing creation from the normal giving flow. Affordable multimodal AI makes this practical even when the item is free.

## What works today

- **Give:** Take a photo and publish without typing a title or description. With permission, the browser supplies approximate location; posting also works if location is unavailable. No user registration form.
- **Find:** Browse nearby photos in estimated 5/10/15/30-minute walking-distance bands, see AI-generated titles, categories and tags in item details, claim an available item or express interest in a claimed item.
- **Me:** Track giving and finding activity, open filtered item lists, release claims, remove eligible listings and mark claimed items as picked up.
- **Lifecycle:** A database-backed atomic claim prevents two successful active claims on the same item. Physical handoffs are arranged outside the application.

## How Muse Ember powers LetGo

The server sends the listing image to Meta's Muse Ember model (`muse-ember-1.0`) for structured metadata extraction. Publishing does not wait for inference: the photo can be discovered before enrichment finishes. The generated title, category and tags add context without asking the giver to fill a form.

This is not a standalone image analyzer. It is an application workflow that uses inexpensive multimodal inference to replace human listing work. Actual inference cost varies by image and model usage; final hackathon spending is documented separately in the submission evidence.

## Architecture

```mermaid
flowchart TD
    A[Mobile browser: Give / Find / Me] --> B[Next.js on Vercel]
    A --> C[Supabase anonymous Auth and Storage]
    B --> D[Supabase Postgres: items, claims, wants]
    B --> E[Muse Ember API: image to structured metadata]
    E --> B
    B --> D
```

- Next.js and React mobile web interface, deployed over HTTPS.
- Supabase anonymous authentication, PostgreSQL, row-level security and image storage.
- Server-side identity and ownership checks for privileged actions; atomic PostgreSQL claim operation.
- Browser/device geolocation (not photo EXIF extraction); coordinates rounded to three decimal places before storage. Distance bands use straight-line distance and an assumed walking speed, not routed travel times.
- Server-only model credentials, authenticated enrichment, image validation, duplicate-work mitigation and a process-local inference budget guard.

## Run locally

Prerequisites: Node.js 18.17+ (use a supported Node release), npm, a dedicated Supabase test project and a Muse Ember API key for enrichment.

1. Clone this repository and run `npm ci`.
2. Copy `.env.local.example` to `.env.local` and configure the Supabase URL, anonymous key, service-role key and model API key. Never commit real credentials.
3. Enable anonymous sign-ins in Supabase and apply the SQL files in `supabase/migrations/` in numerical order (001–012) to a fresh test project.
4. Run `npm run dev` and open `http://localhost:3000`. For real mobile camera/location testing, use HTTPS.
5. Run `npm run build` to check the production build.

Use dedicated test data and review the scripts before executing them. Do not point destructive test operations at a live database.

## Hackathon submission

Muse Ember Hackathon, November 23–December 2, 2026. Solo developer project using Muse Code and the Muse Ember API, with AI-assisted review and documentation.

**Scope and provenance:** An initial, self-authored UI prototype predates the hackathon window (November 2). The functional Muse Code implementation began November 27, during the event: photo publishing, anonymous authentication, database-backed item lifecycle and discovery, Ember image enrichment, demand signals, activity views, security hardening and deployment. The demo focuses on those functional contributions. The earlier prototype is not claimed as new hackathon work.

- [Prompt/token trace](docs/prompt-trace.md)
- [Submission trace](docs/submission-trace.md) — CLI token totals and owner-reported spend; final official usage screenshot supplied separately
- [Demo recording script](docs/demo-script.md)
- [API test log](docs/api-test-log.md)
- [Three-device test cases](docs/test-cases-3-device.md)
- [Release and submission tracker](https://github.com/cefs99/letgo/issues/16)

The hard hackathon budget is $10. The owner-reported balance was $0.86 ($9.14 consumed); the demo narration estimates spending at about $9.15. These are provisional figures, not a substitute for the final Meta usage screenshot. CLI token counts are not equivalent to billed token totals. The exported Muse Code trajectory and official usage screenshot are separate submission artifacts.

## Prototype boundaries and roadmap

This is a controlled hackathon prototype, not a production-ready public marketplace. Pickup coordination is not implemented; the completed-pickup state records a handoff arranged externally. Distance bands are approximate and have known edge cases. Photo EXIF removal, durable spending controls, public-beta abuse controls and dependency updates remain future work. Anonymous identities can be lost when browser storage is cleared.

Next: privacy-safe contactless pickup ([#17](https://github.com/cefs99/letgo/issues/17)), better proximity filtering, image normalization and measured inference economics. Do not enable unrestricted public posting or paid inference without additional safeguards.

**Give more. Waste less. Including your time.**
