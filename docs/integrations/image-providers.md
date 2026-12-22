# Image providers

Access date for every source: 2026-12-22.

**VERIFIED** = read on the linked official page (through a page-summarising fetch tool).
**UNVERIFIED** = search excerpt only, inference, or not found.
Model names and prices change often. Read the model list at runtime and keep IDs in configuration.

## 1. OpenAI GPT Image

| Topic | Fact | Status | Source |
|---|---|---|---|
| Model IDs | `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare`, `gpt-image-2.5-sunburst`, `gpt-image-2.5-flare` (2.5 snapshots end `-2026-09-08`). `gpt-image-2` is deprecated. | VERIFIED | https://developers.openai.com/api/docs/models ; https://developers.openai.com/api/reference/resources/images/methods/edit |
| Endpoints | `POST /v1/images/generations`, `POST /v1/images/edits`, or the Responses `image_generation` tool. | VERIFIED | https://developers.openai.com/api/docs/guides/image-generation |
| Eligibility | Organization verification may be required (government ID and/or business details). | VERIFIED | same ; https://help.openai.com/en/articles/10910291-api-organization-verification |
| Region | Egypt is a supported country. | VERIFIED | https://developers.openai.com/api/docs/supported-countries |
| Waitlist | None found. | UNVERIFIED | - |
| Subscription | API is billed separately from ChatGPT. Pro 100/200/500 and eligible Business seats get monthly API credits (usable on Images, no rollover). Plus gets none. | VERIFIED | https://developers.openai.com/api/docs/pricing ; https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions |
| Billing unit | Tokens, per 1M: image input 8 USD, image output 30 USD, text input 5 USD; Batch half price. | VERIFIED | https://developers.openai.com/api/docs/pricing |
| Edit / references | Up to 16 input images; mask (prompt-guided) or markup overlay. | VERIFIED | edit reference above |
| Sizes | `auto`, 1024x1024, 1536x1024, 1024x1536, or custom: multiples of 16, ratio 1:3 to 3:1, edge max 3840, 655,360 to 8,294,400 pixels. | VERIFIED | image generation guide |
| Formats | PNG (default), JPEG, WebP; SVG and animated GIF on 2.6. | VERIFIED | same |
| Transparency | `background: transparent` with PNG or WebP. | VERIFIED | same |
| Sync / async | Synchronous response, optional partial-image streaming; Batch pricing exists. Responses background mode for images is not documented. | VERIFIED / background UNVERIFIED | same ; https://developers.openai.com/api/docs/guides/background |
| Model list | `GET /v1/models`. | VERIFIED | https://developers.openai.com/api/reference/resources/models/methods/list |
| Usage | Each response has token `usage`. Org endpoints `/v1/organization/usage/images` and `/v1/organization/costs` need an admin key. | response VERIFIED; org endpoints UNVERIFIED (search excerpt) | edit reference ; https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs/ |
| Data | No training unless you opt in; image endpoints keep abuse logs 30 days; zero retention needs approval. | VERIFIED | https://developers.openai.com/api/docs/guides/your-data |

## 2. Google Nano Banana

### 2a. Gemini API

| Topic | Fact | Status | Source |
|---|---|---|---|
| Model IDs | `gemini-nano-banana-3`, `gemini-nano-banana-2.1`, `gemini-3.1-flash-image`, `gemini-3.1-flash-lite-image`, `gemini-3-pro-image`; `gemini-2.5-flash-image` shuts down 2027-03-15. | VERIFIED | https://aistudio.google.com/docs/models ; https://aistudio.google.com/docs/deprecations |
| Access | API key; no free tier for image models; 18+. EEA/UK/Switzerland end users require Paid Services. | VERIFIED | https://aistudio.google.com/docs/pricing ; https://aistudio.google.com/docs/terms |
| Region | Egypt is listed. | VERIFIED | https://aistudio.google.com/docs/available-regions |
| Waitlist | None found. | UNVERIFIED | - |
| Subscription | Google AI Pro includes 10 USD/month, Ultra 40 or 100 USD/month in claimable API credits for a paid key. The subscription is not itself API access. | VERIFIED (credits) | https://aistudio.google.com/docs/google-ai-plans |
| Billing unit | Output tokens, shown per image. NB3: 1K 0.0336, 2K 0.0504, 4K 0.113, 8K 0.3402 USD (Batch half). Pro: 0.134 (1K/2K), 0.24 (4K). NB2: 0.067 (1K). | VERIFIED | https://aistudio.google.com/docs/pricing |
| Edit / references | Editing supported; up to 14 reference images. Flash Lite is weak with multiple references. | VERIFIED | https://aistudio.google.com/docs/image-generation |
| Sizes / ratios | 1K, 2K, 4K (NB3 also 8K; NB2 also 512px). Ratios include 1:4, 4:1, 1:8, 8:1 on NB3, 2.1, 3.1 Flash. | VERIFIED | same |
| Formats | PNG, JPEG; NB3 can return layered SVG. All output carries SynthID. | VERIFIED | same |
| Transparency | NB3 only: `response_format.background = transparent` (v1beta, PNG). | VERIFIED | same |
| Sync / async | Synchronous; Batch API targets 24 h, expires after 48 h. | VERIFIED | https://aistudio.google.com/docs/batch-api |
| Model list | `GET /v1beta/models`. | VERIFIED | https://aistudio.google.com/api-reference/models |
| Usage | Dashboards, Cloud Billing and Cloud Monitoring; no AI Studio spend API found. | UNVERIFIED (search excerpt, forum) | https://discuss.ai.google.dev/t/centralized-api-monitoring-where-can-i-view-usage/106232 |
| Data | Paid: no product improvement use. Unpaid: used and may be human reviewed (EEA/CH/UK get paid terms). Abuse monitoring retention 55 days. | VERIFIED | https://aistudio.google.com/docs/terms ; https://aistudio.google.com/docs/usage-policies |

### 2b. Vertex AI (now "Gemini Enterprise Agent Platform")

| Topic | Fact | Status | Source |
|---|---|---|---|
| Model IDs | `gemini-nano-banana-3` confirmed. Others (`gemini-nano-banana-2.1`, `gemini-3-pro-image`, `gemini-3.1-flash-image`, `-lite-image`) seen in search. | NB3 VERIFIED; others UNVERIFIED | https://docs.cloud.google.com/gemini/platform/models/gemini/nano-banana-3 |
| Access | Google Cloud project, billing, IAM auth. NB3 is served on `global` only; no data residency or CMEK at launch. | endpoint VERIFIED; project/IAM UNVERIFIED (not fetched) | same |
| Capabilities | 1K to 8K, custom sizes about 512 to 2048 square, ratios 1:8 to 8:1, up to 14 references, PNG/JPEG/SVG layers, transparency, batch. | VERIFIED | same |
| Subscription | Consumer plans do not cover Vertex. AI plan cloud credits applying here was not checked. | UNVERIFIED | - |
| Billing / price | Vertex price list not read. | UNVERIFIED | - |
| Model list | `publishers.models.list` (v1beta1). | UNVERIFIED (search excerpt) | https://docs.cloud.google.com/vertex-ai/docs/reference/rest/v1beta1/publishers.models/list |
| Usage | Cloud Billing / Monitoring. | UNVERIFIED | - |
| Data | No training without permission. Abuse logging can apply under Cloud terms; implicit cache deleted within 24 h; Interactions API `store` defaults to true. | VERIFIED | https://docs.cloud.google.com/vertex-ai/generative-ai/docs/vertex-ai-zero-data-retention |

## 3. Meta Muse Image (Meta Model API)

| Topic | Fact | Status | Source |
|---|---|---|---|
| Model IDs | `muse-image-2.0`, `muse-image-1.0`. | VERIFIED | https://dev.meta.ai/docs/models |
| Endpoints | Base `https://api.meta.ai/v1`; `/images/generations`, `/images/edits`; bearer key. 2.0 is not on Responses/Chat; 1.0 is on Responses for multi-turn. | VERIFIED | https://dev.meta.ai/docs/muse-image |
| Eligibility | 18+, supported country, team owner in supported region. Payment method step. | age/region VERIFIED; payment UNVERIFIED (excerpt) | https://dev.meta.ai/help/accounts-and-login/sign-up |
| Region | Egypt is not on the restricted list; that does not prove it is supported. | **UNVERIFIED** | https://dev.meta.ai/legal/geographic-use-policy ; https://dev.meta.ai/help/accounts-and-login/supported-countries |
| Waitlist | None mentioned. | UNVERIFIED | sign-up page |
| Subscription | Muse Code plans (Everyday Usage and up) include Muse Image inside Muse Code only. Other keys are pay-as-you-go. Meta AI consumer plans: no API inclusion found. | VERIFIED / consumer UNVERIFIED | https://dev.meta.ai/docs/muse-code/subscriptions |
| Billing unit | 0.01 USD per returned image (both models). | VERIFIED | https://dev.meta.ai/docs/pricing-rate-limits |
| Rate limits | 1.0: 150 requests per minute per team. 2.0: not seen. | VERIFIED / UNVERIFIED | same |
| Edit / references | 2.0: up to 10 inputs, referenced as `@Image1`...; `file_id`, data URL or public URL. 1.0 has no `@Image` tags. | VERIFIED | https://dev.meta.ai/docs/muse-image |
| Sizes | 2.0: `WxH` pixels, ratio 1:4 to 4:1, 262,144 to 4,608,000 pixels, `n` 1 to 10. Ratio strings like `16x9` fail. 1.0 uses size as ratio only. | VERIFIED | same |
| Formats | `webp` (default), `png`, `jpeg`; `b64_json` only. | VERIFIED | same |
| Transparency | Not documented. | UNVERIFIED | - |
| Sync / async | Single synchronous response. | VERIFIED | same |
| Model list | `GET /v1/models`, `GET /v1/models/{model}`. | VERIFIED | https://dev.meta.ai/docs/models |
| Usage | Dashboard; no usage API found. | UNVERIFIED | https://dev.meta.ai/help/policies-and-privacy/zero-data-retention |
| Data | Standard Services: no training. Discounted Services: content may train models. Retention period not stated on commitments page. Zero retention covers both image models but only by approved request. | VERIFIED | https://dev.meta.ai/legal/commitments ; https://dev.meta.ai/help/policies-and-privacy/zero-data-retention |

## Adapter notes (inference)

- One shape does not fit all: sizes differ (pixels vs ratio plus tier), as do reference limits (16 / 14 / 10) and transparency. Expose per-model capabilities.
- Treat generation as a local async job even though the APIs answer synchronously.
- None of the model list endpoints is documented as returning image capabilities, so keep a local capability table.

## Pre-coding verification checklist

Needs your own accounts; some steps cost money, so get approval first.

- [ ] Meta: open the supported-countries page and confirm sign-up works from your country.
- [ ] Meta: confirm your team is on Standard (not Discounted) Services.
- [ ] OpenAI: create the API organization, complete verification if asked, note rate tier.
- [ ] Google: create a paid-tier key; decide Gemini API or Vertex (or both).
- [ ] Each provider: call the model list endpoint and record the exact IDs (free).
- [ ] Each provider: one generate and one multi-reference edit, after cost approval; record latency, response shape, usage fields, error shapes.
- [ ] Test transparency on each model you intend to offer it for.
- [ ] Re-read prices, deprecation dates and data terms.
- [ ] Decide whether users bring their own keys; check each provider's terms allow it (not researched).
- [ ] Check output usage rights, content labelling duties and SynthID implications (not researched).
