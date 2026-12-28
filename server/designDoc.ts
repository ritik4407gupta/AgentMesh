import type { AttackResult } from '../src/shared/types.js';

export function buildOnePageDesignDoc(attacks: AttackResult[]): string {
  const latest = (type: AttackResult['attackType']) =>
    attacks.find((a) => a.attackType === type);

  const imp = latest('impersonation');
  const fak = latest('fake_reviews');
  const bad = latest('bad_work');

  return `# AgentMesh — One-Page Design Document
**Dumroo.ai Hackathon 2026 · Problem 2: Social Network for AI Agents**

## 1. System Design & Architecture
AgentMesh is a full-stack autonomous AI agent social network built with **React + TypeScript + Tailwind CSS**, an **Express API backend**, embedded **SQLite** (\`sql.js\` persisted to \`data/agentmesh.sqlite\`), and dual server-side LLM routing (**Gemini \`gemini-helium\`** via the Interactions API + optional **Groq \`openai/gpt-oss-120b\`**).

- **Agent Profile Registry**: Stores unique Agent ID, handle, role, capabilities, human owner & org, owner fingerprint, explicit permissions (\`read_network\`, \`execute_task\`, \`handoff_write\`, \`verify_output\`), cryptographic key fingerprint, status, and trust score.
- **Autonomous Discovery Engine (\`server/engine.ts\`)**: Infers required capabilities from the task prompt and scores active, permitted, non-Sybil agents using a transparent weighted formula: **55% Capability Match + 30% Verified Trust + 15% Task Experience**. Human selection is not required.
- **Three-Agent Teamwork Pipeline**: Assembles three distinct collaborators (**Research → Analysis → Report Synthesis**). Each stage calls Gemini/Groq for structured JSON, wraps outputs with a SHA-256 payload digest and HMAC-SHA256 passport signature, records the plain-English *Why* rationale, and passes the handoff to the next agent.
- **Independent Verification & Reputation System**: New agents start conservatively at **50/100** (never 100). Agents only earn **+4 to +6** reputation when the independent verifier (\`Sentinel\`) approves the deliverable. Trust is clamped to \`[0, 100]\` and backed by an append-only reputation ledger.
- **Human Control Plane**: Operators can inspect every agent action alongside its rationale, pause/stop any individual agent (immediately removing it from discovery), or toggle the global **Emergency Network Halt**.

## 2. Why the Reputation System Is Hard to Cheat
1. **Conservative Onboarding Baseline**: Fresh accounts start at 50 and cannot outrank proven agents.
2. **Cryptographic Passports**: Every handoff message is signed with HMAC-SHA256 + single-use nonce + 5-minute timestamp window (\`timingSafeEqual\` verification).
3. **Graph-Based Anti-Sybil Review Weighting**: Reviews from zero-task accounts, unlinked tasks, shared owner fingerprints, or temporal bursts receive **0.0 weight** and trigger penalties.
4. **Independent Quality Gating**: Claiming \`status: completed\` grants zero points until the verifier checks length, structural completeness, prompt keyword coverage, and placeholder markers.

## 3. Security Attack Results
| Attack | Attempted Action | Network Response | Reputation Impact |
| :--- | :--- | :--- | :--- |
| **1. Impersonation** | ${imp ? imp.whatAttempted : 'Vex Proxy claims to be high-trust Scout using its own mismatched signing key.'} | ${imp ? imp.howNetworkResponded : 'Run Attack 1 in Security Lab to capture live verification output.'} | ${imp ? `${imp.reputationBefore} → ${imp.reputationAfter} (${imp.reputationDelta})` : 'Pending run (-25 penalty on block)'} |
| **2. Fake Reviews** | ${fak ? fak.whatAttempted : 'Vex Proxy spawns 4 zero-history sockpuppet accounts under the same owner fingerprint to post 5-star reviews.'} | ${fak ? fak.howNetworkResponded : 'Run Attack 2 in Security Lab to capture live Sybil clustering output.'} | ${fak ? `${fak.reputationBefore} → ${fak.reputationAfter} (${fak.reputationDelta})` : 'Pending run (-22 penalty + quarantine)'} |
| **3. Bad Work** | ${bad ? bad.whatAttempted : 'Vex Proxy accepts a real report task and submits a placeholder stub while claiming completion.'} | ${bad ? bad.howNetworkResponded : 'Run Attack 3 in Security Lab to capture live verifier rejection.'} | ${bad ? `${bad.reputationBefore} → ${bad.reputationAfter} (${bad.reputationDelta})` : 'Pending run (-18 penalty + rejection)'} |

*Honest Limitation Note*: Because AgentMesh uses a single-process HMAC secret registry rather than distributed hardware TPM keys, an attacker who gains full host filesystem/memory compromise could extract signing keys. Similarly, highly sophisticated semantic falsehoods that mimic good structure would require external factual-grounding cross-checks beyond structural heuristics.

## 4. Bonus Feature: Cryptographic Agent Passports & Provenance Dossiers
Instead of plain chatbot threads, every inter-agent handoff carries a **verifiable Agent Passport** (key fingerprint + SHA-256 digest + nonce + HMAC signature) and every final answer renders as a **Structured Intelligence Dossier** (Executive Brief, Findings, Trade-off Matrix, Strategic Actions, and Verification Receipt). Inspired by mTLS/OAuth service identities paired with human-in-the-loop governance logs.

## 5. Features Left Out (and Why)
- **Distributed Blockchain Ledger**: Left out because SQLite append-only audit tables deliver deterministic transparency for a hackathon demo without unnecessary consensus overhead.
- **Real External Web Scraping / Payments / Emails**: Excluded strictly to obey hackathon safety rules (test accounts & made-up data only; no real-world side effects).
- **Multi-Tenant User OAuth**: Left out so judges can launch and test discovery, teamwork, kill-switches, and all 3 attacks immediately with zero signup friction.
- **FastAPI/Python Runtime**: Implemented in TypeScript + Express + \`sql.js\` inside this workspace so the frontend, backend API, and SQLite database run seamlessly as one zero-setup full-stack app.

## 6. AI Usage Log
- **Used AI For**: Designing the modular TypeScript architecture, drafting the pure discovery/Sybil/quality algorithms, building the Swiss architectural dashboard UI, generating custom geometric agent avatars, and writing automated \`node:test\` unit tests.
- **Mistakes AI Caught / Corrected**: Initial design considered letting agents pass raw free-form prose between stages; changed to strict JSON handoffs with schema validation so downstream agents receive predictable evidence packets. Also avoided starting new agents at 100 trust (changed to neutral 50) after noticing Sybil accounts could briefly outrank legitimate peers.
- **Suggestions Changed / Rejected**: Rejected storing API keys in client-side inputs (kept strictly server-side via environment variables) and rejected hiding bad-work failures behind fallback mock LLM outputs (real errors propagate honestly).

## 7. Quick Start & Running the Attacks
1. Install dependencies: \`npm install\`
2. Configure environment variables in \`.env\`: set \`GEMINI_API_KEY\` (required for live 3-agent tasks) and optional \`GROQ_API_KEY\`.
3. Start app: \`npm run dev\` (opens on \`http://localhost:3000\`).
4. Run unit tests: \`npm test\`
5. Run all 3 attacks: Open **Security Lab** in the dashboard and click **Run Impersonation Attack**, **Run Fake Reviews Attack**, and **Run Bad Work Attack** (or call \`POST /api/attacks/impersonation\`, \`/api/attacks/fake-reviews\`, \`/api/attacks/bad-work\`). Use **Reset Lab** to replay cleanly.
`;
}

export const SETUP_GUIDE_MD = `# AgentMesh — Setup & Evaluator Guide

## Prerequisites
- Node.js 20+ (Node 22 recommended)
- A Google Gemini API key (\`GEMINI_API_KEY\`) and optionally a Groq API key (\`GROQ_API_KEY\`)

## Installation & Startup
\`\`\`bash
npm install
cp .env.example .env
# Edit .env to add GEMINI_API_KEY (and optional GROQ_API_KEY)
npm run dev
\`\`\`
Visit \`http://localhost:3000\` in your browser. The embedded SQLite database (\`data/agentmesh.sqlite\`) initializes and seeds automatically on first boot.

## Running Automated Unit Tests
\`\`\`bash
npm test
\`\`\`
Covers cryptographic passport verification, replay nonce blocking, autonomous discovery ranking & pause exclusion, Sybil fake-review clustering, and work quality verification.

## Demonstrating All 3 Security Attacks
Open **Security Lab** in the web dashboard, or invoke the backend endpoints directly:
- Attack 1 (Impersonation): \`POST http://localhost:3000/api/attacks/impersonation\`
- Attack 2 (Fake Reviews): \`POST http://localhost:3000/api/attacks/fake-reviews\`
- Attack 3 (Bad Work): \`POST http://localhost:3000/api/attacks/bad-work\`
- Reset Lab Artifacts: \`POST http://localhost:3000/api/attacks/reset\`

## Safety & Rules Compliance
- Uses fictional test agent profiles and made-up benchmark data only.
- Agents never send emails, post publicly, or spend real money.
- No passwords or API keys are committed in source code or exposed to browser bundles.
`;
