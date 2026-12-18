# GetYourHistory.com

Turn one ancestor's name and a place they lived into an illustrated family chronicle and a silent-readable story video. The four screens match the Figma file "GetYourHistory — 4-Screen Prototype" exactly.

**Stack:** Next.js 15 (App Router), Tailwind, Claude API with web search, Wikimedia Commons images, Supabase Postgres, Stripe Checkout. Hosted on Vercel.

## How it works

| Screen | Route | What happens |
|---|---|---|
| 1. Family Names | `/` | Intake form → `POST /api/projects` |
| 2. Confirm Match | `/p/[id]/confirm` | Claude searches the web and proposes identity clusters (`POST /api/projects/[id]/matches`) |
| 3. Story Preview | `/p/[id]` | `POST /api/projects/[id]/research` starts the deep research **in the background** (`after()`, up to 800 s). The page polls and shows the live search log. Then: video preview (scenes 1–4 free), Prologue + Chapter I, route map, locked chapters, pricing. |
| Checkout | `POST /api/checkout` | Stripe Checkout for $39 / $59 / $29. The webhook (`/api/stripe/webhook`) and the return page both record the order. |
| 4. Full Chronicle | `/p/[id]/library` | Everything the customer bought: full chapters, pedigree, sources, Word download, print-to-PDF, full video player, and an in-browser **MP4 export** (16:9 and 9:16, full HD). |

Paid content never leaves the server before purchase: `lib/gate.ts` strips locked chapters and scenes from every API response.

## Run locally (no keys needed)

```bash
npm install
npm run dev   # http://localhost:3000
```

With no keys the app runs in **demo mode**: sample research, a file-based database in `.data/`, and the $0 team demo unlock instead of Stripe.

## Production setup on Vercel

1. **Import this repo** in Vercel. Research jobs are capped at 300 s, which every plan allows. On Pro you can raise `maxDuration` to 800 in `app/api/projects/[id]/research/route.ts`.
2. **Supabase:** the project "Get Your History" (`iwsjbqhhhkwxxrkhtofm`) already has its tables (see `supabase/migrations`). In Vercel, set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (the secret key from the project's API Keys page). New schema changes go in a new file in `supabase/migrations` (`npx supabase migration new <name>`).
3. **Anthropic:** create an API key at console.anthropic.com.
4. **Stripe:** create three one-time Prices ($39 Illustrated Document, $59 Complete Bundle, $29 Story Video) and copy their IDs. Add a webhook endpoint `https://<your-domain>/api/stripe/webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`, then copy its signing secret.
5. **Environment variables:** add every value from `.env.example` in Vercel → Settings → Environment Variables. Set `ALLOW_DEMO_UNLOCK=false` for launch.
6. **Domain:** point getyourhistory.com at Vercel.

## Costs per family (approximate)

A family typically costs **$0.50–$1.50** in Claude tokens plus 10–25 web searches at $0.01 each. Each project records its actual cost in `projects.cost_usd`.
