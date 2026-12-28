<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/a16e130a-4695-4dbf-8e39-2de35523a682

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## UI restyle (Agora look)

Frontend only. `The restyle itself did not touch backend code. Later fixes are listed below.

- Theme: warm paper background, clay accent, moss for success, brick for errors (`src/index.css`).
- Fonts: Fraunces for headings, Instrument Sans for text (`index.html`).
- Colours: hard-coded blue and grey values replaced in `src/App.tsx` and `src/components/`.
- AI answers (`DossierView.tsx`): question, headline, summary, selectable findings with evidence, actions, open questions, then the agents. The comparison table and signed handoffs are collapsible.

## Setup

```bash
npm pkg set 'devDependencies.esbuild=^0.28.2'   # already applied in this zip
npm install
npm run dev
```

Set your keys in `.env`, and optionally `GROQ_MODELS=openai/gpt-oss-120b,openai/gpt-oss-20b` (this is also the default).

## Fixes

- Groq now receives the expected JSON shape; incomplete replies fall back to the next model or provider.
- The network halt activity log is now saved to disk.
- The selected finding no longer carries over when you switch tasks.
