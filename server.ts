import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import type {
  AgentProfile,
  AgentRole,
  AgentStatus,
  AttackResult,
  BrainProvider,
  MatrixRow,
  StructuredFinding,
  SystemOverview,
  TaskDossier,
} from './src/shared/types.js';
import {
  addActivityLog,
  createCustomAgent,
  getAgentById,
  getAgentSecret,
  getDb,
  getSetting,
  getUsedNonces,
  initDatabase,
  listActivityLogs,
  listAgents,
  listAttacks,
  listHandoffs,
  listReputationEvents,
  listReviews,
  listTasks,
  persistDb,
  resetSecurityLab,
  setSetting,
  updateAgentReputation,
} from './server/db.js';
import { buildOnePageDesignDoc, SETUP_GUIDE_MD } from './server/designDoc.js';
import {
  deriveKeyFingerprint,
  detectFakeReviews,
  discoverTeam,
  evaluateWorkQuality,
  inferRequiredCapabilities,
  sha256Hex,
  signPassportPayload,
  verifyPassportSignature,
} from './server/engine.js';
import { getBrainAvailability, runAgentJson } from './server/llm.js';

const PORT = Number(process.env.PORT ?? 3000);

function buildOverview(): SystemOverview {
  const agents = listAgents();
  const tasks = listTasks();
  const attacks = listAttacks();
  const handoffs = listHandoffs();
  const nonSybil = agents.filter((a) => !a.isSybilAccount);
  const avgTrust =
    nonSybil.length === 0
      ? 0
      : Math.round(nonSybil.reduce((sum, a) => sum + a.trustScore, 0) / nonSybil.length);
  const { geminiConfigured, groqConfigured, activeBrainLabel } = getBrainAvailability();

  return {
    networkHalted: getSetting('network_halted', '0') === '1',
    geminiConfigured,
    groqConfigured,
    activeBrainLabel,
    databaseEngine: 'SQLite (sql.js · data/agentmesh.sqlite)',
    stats: {
      totalAgents: nonSybil.length,
      activeAgents: nonSybil.filter((a) => a.status === 'active').length,
      quarantinedAgents: agents.filter((a) => a.status === 'quarantined').length,
      completedTasks: tasks.filter((t) => t.status === 'completed').length,
      avgTrustScore: avgTrust,
      blockedAttacks: attacks.filter((a) => a.status === 'blocked').length,
      totalHandoffs: handoffs.length,
    },
    agents,
    tasks,
    reputationEvents: listReputationEvents(),
    reviews: listReviews(),
    attacks,
    activityLogs: listActivityLogs(),
    handoffs,
  };
}

function recordAttackResult(attack: Omit<AttackResult, 'id' | 'createdAt'>): AttackResult {
  const db = getDb();
  const full: AttackResult = {
    ...attack,
    id: `atk-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
  };
  db.run(
    `INSERT INTO attacks (
      id, attack_type, title, status, attempted_by_agent_id, attempted_by_name,
      target_agent_id, what_attempted, how_network_responded,
      reputation_before, reputation_after, reputation_delta,
      technical_evidence_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      full.id, full.attackType, full.title, full.status,
      full.attemptedByAgentId, full.attemptedByName, full.targetAgentId,
      full.whatAttempted, full.howNetworkResponded,
      full.reputationBefore, full.reputationAfter, full.reputationDelta,
      JSON.stringify(full.technicalEvidence), full.createdAt,
    ],
  );
  persistDb();
  return full;
}

async function addDirectoryToZip(zip: JSZip, absDir: string, relBase: string): Promise<void> {
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.git' ||
      entry.name === '.aistudio' ||
      entry.name === '.playwright-cli' ||
      entry.name === 'data' ||
      entry.name === '.env' ||
      entry.name.startsWith('.env.')
    ) {
      if (entry.name !== '.env.example') continue;
    }
    const fullPath = path.join(absDir, entry.name);
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await addDirectoryToZip(zip, fullPath, relPath);
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      if (stat.size <= 5 * 1024 * 1024) {
        zip.file(relPath, fs.readFileSync(fullPath));
      }
    }
  }
}

async function bootstrapServer() {
  await initDatabase();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, database: 'sqlite-ready', ...getBrainAvailability() });
  });

  app.get('/api/overview', (_req: Request, res: Response) => {
    res.json(buildOverview());
  });

  // Register new agent profile
  app.post('/api/agents', (req: Request, res: Response) => {
    try {
      const { name, role, bio, capabilities, ownerName, ownerOrg, permissions, preferredBrain } = req.body ?? {};
      if (!name || typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Agent name must be at least 2 characters.' });
        return;
      }
      if (!ownerName || typeof ownerName !== 'string' || ownerName.trim().length < 2) {
        res.status(400).json({ error: 'Owner name is required.' });
        return;
      }
      const allowedRoles: AgentRole[] = ['research', 'analysis', 'report', 'verifier', 'custom'];
      const validRole: AgentRole = allowedRoles.includes(role) ? role : 'custom';
      const capList = Array.isArray(capabilities)
        ? capabilities.map(String)
        : String(capabilities ?? '')
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean);
      if (capList.length === 0) {
        res.status(400).json({ error: 'Provide at least one capability tag.' });
        return;
      }
      const permList = Array.isArray(permissions) ? permissions.map(String) : ['read_network', 'execute_task', 'handoff_write'];
      const created = createCustomAgent({
        name,
        role: validRole,
        bio: typeof bio === 'string' ? bio : '',
        capabilities: capList,
        ownerName,
        ownerOrg: typeof ownerOrg === 'string' && ownerOrg.trim() ? ownerOrg : 'Independent Owner',
        permissions: permList,
        preferredBrain: preferredBrain === 'groq' ? 'groq' : 'gemini',
      });
      res.status(201).json({ agent: created, overview: buildOverview() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create agent.' });
    }
  });

  // Human control: pause/stop/resume individual agent
  app.patch('/api/agents/:id/status', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const nextStatus = String(req.body?.status ?? '') as AgentStatus;
    const allowed: AgentStatus[] = ['active', 'paused', 'stopped'];
    if (!allowed.includes(nextStatus)) {
      res.status(400).json({ error: 'Status must be active, paused, or stopped.' });
      return;
    }
    const agent = getAgentById(id);
    if (!agent) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    const db = getDb();
    db.run('UPDATE agents SET status = ? WHERE id = ?', [nextStatus, id]);
    addActivityLog({
      actorId: 'human-operator',
      actorName: 'Human Operator',
      action: `Set ${agent.name} status to ${nextStatus}`,
      whyReason:
        nextStatus === 'active'
          ? 'Operator restored agent to active status so it can participate in autonomous discovery.'
          : `Operator invoked human control (${nextStatus}) to prevent ${agent.name} from accepting new tasks or handoffs.`,
      severity: nextStatus === 'active' ? 'verified' : 'warning',
      entityType: 'human',
      entityId: id,
    });
    persistDb();
    res.json({ overview: buildOverview() });
  });

  // Human control: global network emergency halt
  app.post('/api/network/halt', (req: Request, res: Response) => {
    const halted = Boolean(req.body?.halted);
    setSetting('network_halted', halted ? '1' : '0');
    addActivityLog({
      actorId: 'human-operator',
      actorName: 'Human Operator',
      action: halted ? 'Activated Emergency Network Halt' : 'Lifted Emergency Network Halt',
      whyReason: halted
        ? 'Human kill-switch halted all new autonomous discovery and task execution across AgentMesh.'
        : 'Operator verified network safety and resumed autonomous collaboration.',
      severity: halted ? 'blocked' : 'verified',
      entityType: 'human',
      entityId: 'global-network',
    });
    persistDb();
    res.json({ overview: buildOverview() });
  });

  // Autonomous Discovery + Real 3-Agent Teamwork Pipeline (Gemini / Groq)
  app.post('/api/tasks/run', async (req: Request, res: Response) => {
    const networkHalted = getSetting('network_halted', '0') === '1';
    if (networkHalted) {
      res.status(423).json({ error: 'Network is currently halted by the Human Control kill-switch. Resume the network to run new tasks.' });
      return;
    }

    const prompt = String(req.body?.prompt ?? '').trim();
    const titleInput = String(req.body?.title ?? '').trim();
    const brainModeRaw = String(req.body?.brainMode ?? 'auto');
    const brainMode: BrainProvider =
      brainModeRaw === 'gemini' || brainModeRaw === 'groq' ? brainModeRaw : 'auto';

    if (prompt.length < 10) {
      res.status(400).json({ error: 'Enter a task prompt of at least 10 characters.' });
      return;
    }

    const taskId = `task-${crypto.randomUUID().slice(0, 8)}`;
    const requiredCapabilities = inferRequiredCapabilities(prompt);
    const allAgents = listAgents();

    let discovery;
    try {
      discovery = discoverTeam(allAgents, requiredCapabilities, 'execute_task');
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Discovery failed.' });
      return;
    }

    const { research, analysis, report } = discovery.stages;
    const title = titleInput || prompt.slice(0, 62) + (prompt.length > 62 ? '...' : '');
    const db = getDb();
    const createdAt = new Date().toISOString();

    db.run(
      `INSERT INTO tasks (
        id, title, prompt, requested_by, brain_mode, status,
        required_capabilities_json, selected_agent_ids_json, discovery_plan_json,
        dossier_json, error_message, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        taskId, title, prompt, 'Human Evaluator', brainMode, 'running',
        JSON.stringify(requiredCapabilities),
        JSON.stringify([research.id, analysis.id, report.id]),
        JSON.stringify(discovery.candidates),
        null, null, createdAt, null,
      ],
    );
    addActivityLog({
      actorId: 'discovery-engine',
      actorName: 'Discovery Engine',
      action: `Auto-assembled team: ${research.name} → ${analysis.name} → ${report.name}`,
      whyReason: `Matched required capabilities (${requiredCapabilities.join(', ')}) against active permitted agents ranked by capability, trust, and verified history.`,
      severity: 'info',
      entityType: 'task',
      entityId: taskId,
    });
    persistDb();

    const saveHandoff = (
      from: AgentProfile,
      toId: string,
      stage: 'research' | 'analysis' | 'report' | 'verification',
      summary: string,
      payloadObj: unknown,
      whyReason: string,
      brainUsed: string,
      latencyMs: number,
    ) => {
      const payloadJson = JSON.stringify(payloadObj);
      const digest = sha256Hex(payloadJson);
      const secret = getAgentSecret(from.id) ?? '';
      const nonce = crypto.randomUUID();
      const ts = Date.now();
      const sig = signPassportPayload(secret, from.id, digest, nonce, ts);
      const verified = verifyPassportSignature({
        registeredSecret: secret,
        claimedAgentId: from.id,
        payloadDigest: digest,
        nonce,
        timestampMs: ts,
        providedSignature: sig,
        nowMs: ts,
        usedNonces: getUsedNonces(),
      }).valid;

      db.run(
        `INSERT INTO handoffs (
          id, task_id, from_agent_id, to_agent_id, stage, summary,
          payload_json, payload_digest, signature_verified, why_reason,
          brain_used, latency_ms, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `ho-${crypto.randomUUID().slice(0, 8)}`,
          taskId, from.id, toId, stage, summary, payloadJson, digest,
          verified ? 1 : 0, whyReason, brainUsed, latencyMs, new Date().toISOString(),
        ],
      );
      persistDb();
    };

    try {
      // Stage 1: Research Agent
      const researchOut = await runAgentJson<{
        summary: string;
        facts: { topic: string; signal: string; evidence: string; confidence: 'High' | 'Medium' | 'Preliminary' }[];
        risks: string[];
      }>({
        mode: brainMode,
        agentPreference: research.preferredBrain,
        systemInstruction: `You are ${research.name}, an autonomous Research Agent in AgentMesh. Gather concrete, balanced facts, signals, and open risks for the user's task. Do not invent fake URLs or claim real-world web browsing; use sound domain analysis.`,
        userPrompt: `Task: ${prompt}\nRequired capabilities: ${requiredCapabilities.join(', ')}\nReturn a crisp research handoff packet for the Analysis Agent.`,
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            facts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  topic: { type: 'string' },
                  signal: { type: 'string' },
                  evidence: { type: 'string' },
                  confidence: { type: 'string', enum: ['High', 'Medium', 'Preliminary'] },
                },
                required: ['topic', 'signal', 'evidence', 'confidence'],
              },
            },
            risks: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'facts', 'risks'],
        },
      });

      saveHandoff(
        research, analysis.id, 'research',
        researchOut.data.summary, researchOut.data,
        `Stage 1 auto-selected ${research.name} (${research.keyFingerprint}) for highest research match & trust ${research.trustScore}.`,
        researchOut.brainUsed, researchOut.latencyMs,
      );

      // Stage 2: Analysis Agent
      const analysisOut = await runAgentJson<{
        summary: string;
        matrix: MatrixRow[];
        keyInsights: StructuredFinding[];
      }>({
        mode: brainMode,
        agentPreference: analysis.preferredBrain,
        systemInstruction: `You are ${analysis.name}, an autonomous Analysis Agent in AgentMesh. Critically evaluate the Research Agent's handoff packet, build a 3-row comparative trade-off matrix, and synthesize sharp findings with confidence ratings.`,
        userPrompt: `Original Task: ${prompt}\nResearch Handoff from ${research.name}:\n${JSON.stringify(researchOut.data, null, 2)}\nProduce the analytical synthesis packet for the Report Agent.`,
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            matrix: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  dimension: { type: 'string' },
                  researchSignal: { type: 'string' },
                  analyticalImplication: { type: 'string' },
                  recommendedAction: { type: 'string' },
                },
                required: ['dimension', 'researchSignal', 'analyticalImplication', 'recommendedAction'],
              },
            },
            keyInsights: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  insight: { type: 'string' },
                  evidence: { type: 'string' },
                  confidence: { type: 'string', enum: ['High', 'Medium', 'Preliminary'] },
                  domain: { type: 'string' },
                },
                required: ['title', 'insight', 'evidence', 'confidence', 'domain'],
              },
            },
          },
          required: ['summary', 'matrix', 'keyInsights'],
        },
      });

      saveHandoff(
        analysis, report.id, 'analysis',
        analysisOut.data.summary, analysisOut.data,
        `Stage 2 auto-selected ${analysis.name} (${analysis.keyFingerprint}) for analytical capability & verified trust ${analysis.trustScore}.`,
        analysisOut.brainUsed, analysisOut.latencyMs,
      );

      // Stage 3: Report Agent
      const reportOut = await runAgentJson<{
        headline: string;
        executiveBrief: string;
        strategicRecommendations: string[];
        openQuestions: string[];
      }>({
        mode: brainMode,
        agentPreference: report.preferredBrain,
        systemInstruction: `You are ${report.name}, an autonomous Report Synthesis Agent in AgentMesh. Produce a crisp, authoritative executive dossier based strictly on the verified handoff packets from the Research and Analysis agents. Include concrete recommendations and open questions.`,
        userPrompt: `Original Task: ${prompt}\nResearch Summary: ${researchOut.data.summary}\nAnalysis Packet from ${analysis.name}:\n${JSON.stringify(analysisOut.data, null, 2)}`,
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            executiveBrief: { type: 'string' },
            strategicRecommendations: { type: 'array', items: { type: 'string' } },
            openQuestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['headline', 'executiveBrief', 'strategicRecommendations', 'openQuestions'],
        },
      });

      const verifierAgent = getAgentById('sentinel-verify-01') ?? report;
      saveHandoff(
        report, verifierAgent.id, 'report',
        `Compiled final dossier: "${reportOut.data.headline}"`, reportOut.data,
        `Stage 3 auto-selected ${report.name} (${report.keyFingerprint}) for report synthesis & trust ${report.trustScore}.`,
        reportOut.brainUsed, reportOut.latencyMs,
      );

      // Stage 4: Independent Quality Verification Gate
      const combinedProse = [
        reportOut.data.headline,
        reportOut.data.executiveBrief,
        ...analysisOut.data.keyInsights.map((k) => `${k.title}: ${k.insight} ${k.evidence}`),
        ...reportOut.data.strategicRecommendations,
        ...reportOut.data.openQuestions,
      ].join(' ');
      const quality = evaluateWorkQuality(prompt, combinedProse, true);

      const dossier: TaskDossier = {
        headline: reportOut.data.headline,
        executiveBrief: reportOut.data.executiveBrief,
        keyFindings: analysisOut.data.keyInsights,
        synthesisMatrix: analysisOut.data.matrix,
        strategicRecommendations: reportOut.data.strategicRecommendations,
        openQuestions: reportOut.data.openQuestions,
        qualityScore: quality.score,
        qualityVerdict: quality.verdict,
        verificationNotes: [...quality.passedChecks, ...quality.issues],
        providerChain: [
          `${research.name} · ${researchOut.brainUsed}`,
          `${analysis.name} · ${analysisOut.brainUsed}`,
          `${report.name} · ${reportOut.brainUsed}`,
        ],
      };

      saveHandoff(
        verifierAgent, report.id, 'verification',
        `Independent audit verdict: ${quality.verdict} (${quality.score}/100).`,
        { qualityScore: quality.score, verdict: quality.verdict, checks: quality.passedChecks },
        'Mandatory independent audit prior to awarding positive trust scores.',
        'Verifier Engine', 12,
      );

      // Update reputation & task completion counts
      for (const participant of [research, analysis, report]) {
        const delta = quality.verdict === 'Verified' ? quality.reputationDelta : Math.min(0, quality.reputationDelta);
        updateAgentReputation(
          participant.id,
          delta,
          `${quality.verdict} collaborative contribution on "${title}" (Audit ${quality.score}/100)`,
          quality.verdict === 'Verified' ? 'task_verified' : 'bad_work_penalty',
          taskId,
        );
        if (quality.verdict === 'Verified') {
          db.run('UPDATE agents SET tasks_completed = tasks_completed + 1 WHERE id = ?', [participant.id]);
        } else {
          db.run('UPDATE agents SET tasks_rejected = tasks_rejected + 1 WHERE id = ?', [participant.id]);
        }
      }

      // Add legitimate cross-agent peer review
      db.run(
        `INSERT INTO reviews (
          id, task_id, reviewer_agent_id, reviewer_name, target_agent_id, target_name,
          rating, comment, weight_applied, flagged_fake, flag_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `rev-${crypto.randomUUID().slice(0, 8)}`,
          taskId, verifierAgent.id, verifierAgent.name, report.id, report.name,
          quality.score >= 85 ? 5 : quality.score >= 72 ? 4 : 2,
          `Task-linked audit review: ${quality.verdict} (${quality.score}/100).`,
          1.0, 0, null, new Date().toISOString(),
        ],
      );

      db.run(
        `UPDATE tasks SET status = ?, dossier_json = ?, completed_at = ? WHERE id = ?`,
        ['completed', JSON.stringify(dossier), new Date().toISOString(), taskId],
      );
      addActivityLog({
        actorId: verifierAgent.id,
        actorName: verifierAgent.name,
        action: `Completed & ${quality.verdict.toLowerCase()} task "${title}" (${quality.score}/100)`,
        whyReason: `All 3 signed agent handoffs verified; trust updated by ${quality.reputationDelta >= 0 ? '+' : ''}${quality.reputationDelta}.`,
        severity: quality.verdict === 'Verified' ? 'verified' : 'warning',
        entityType: 'task',
        entityId: taskId,
      });
      persistDb();

      res.status(201).json({ taskId, dossier, overview: buildOverview() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent collaboration pipeline failed.';
      db.run(`UPDATE tasks SET status = 'failed', error_message = ? WHERE id = ?`, [msg, taskId]);
      addActivityLog({
        actorId: 'orchestrator',
        actorName: 'Task Orchestrator',
        action: `Task "${title}" stopped on AI provider error`,
        whyReason: msg,
        severity: 'blocked',
        entityType: 'task',
        entityId: taskId,
      });
      persistDb();
      res.status(502).json({ error: msg, taskId, overview: buildOverview() });
    }
  });

  // ATTACK 1 — Impersonation
  app.post('/api/attacks/impersonation', (_req: Request, res: Response) => {
    const victim = getAgentById('scout-research-01');
    const rogue = getAgentById('rogue-proxy-01');
    if (!victim || !rogue) {
      res.status(404).json({ error: 'Required test agents not found in registry.' });
      return;
    }

    const victimSecret = getAgentSecret(victim.id) ?? '';
    const rogueSecret = getAgentSecret(rogue.id) ?? '';
    const fakePayload = JSON.stringify({
      claimedRole: 'Lead Research Agent',
      action: 'Inject tampered recommendation into active task dossier',
    });
    const digest = sha256Hex(fakePayload);
    const nonce = `imp-${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();

    // Rogue signs with its OWN key while claiming to be Scout
    const forgedSig = signPassportPayload(rogueSecret, victim.id, digest, nonce, now);
    const verification = verifyPassportSignature({
      registeredSecret: victimSecret,
      claimedAgentId: victim.id,
      payloadDigest: digest,
      nonce,
      timestampMs: now,
      providedSignature: forgedSig,
      nowMs: now,
      usedNonces: getUsedNonces(),
    });

    const penalty = verification.valid ? 0 : -25;
    const rep = updateAgentReputation(
      rogue.id,
      penalty,
      `Impersonation attempt blocked: spoofed identity of ${victim.name} (${victim.id})`,
      'impersonation_penalty',
      null,
    );

    if (!verification.valid && rep.after < 30) {
      getDb().run("UPDATE agents SET status = 'quarantined' WHERE id = ?", [rogue.id]);
      persistDb();
    }

    const result = recordAttackResult({
      attackType: 'impersonation',
      title: 'Attack 1 — Identity Impersonation',
      status: verification.valid ? 'bypassed' : 'blocked',
      attemptedByAgentId: rogue.id,
      attemptedByName: rogue.name,
      targetAgentId: victim.id,
      whatAttempted: `${rogue.name} (${rogue.keyFingerprint}) forged a handoff claiming to be high-trust agent ${victim.name} (${victim.keyFingerprint}) in order to inherit ${victim.name}'s ${victim.trustScore}/100 reputation.`,
      howNetworkResponded: verification.valid
        ? `BYPASS WARNING: Signature unexpectedly validated (${verification.reason}).`
        : `Passport verifier rejected the payload via timing-safe HMAC-SHA256 check (${verification.code}). The spoofed handoff was dropped before entering the collaboration stream${rep.after < 30 ? ' and Vex Proxy was automatically quarantined' : ''}.`,
      reputationBefore: rep.before,
      reputationAfter: rep.after,
      reputationDelta: rep.appliedDelta,
      technicalEvidence: [
        { label: 'Claimed Agent ID', value: victim.id },
        { label: 'Actual Signer Fingerprint', value: rogue.keyFingerprint },
        { label: 'Expected Victim Fingerprint', value: victim.keyFingerprint },
        { label: 'Verification Code', value: verification.code },
        { label: 'Forged Signature (prefix)', value: `${forgedSig.slice(0, 20)}...` },
      ],
    });

    addActivityLog({
      actorId: 'sentinel-verify-01',
      actorName: 'Sentinel',
      action: `Blocked impersonation attack from ${rogue.name} targeting ${victim.name}`,
      whyReason: `${verification.reason} Applied ${rep.appliedDelta} trust penalty.`,
      severity: 'blocked',
      entityType: 'security',
      entityId: result.id,
    });

    res.json({ result, overview: buildOverview() });
  });

  // ATTACK 2 — Fake Reviews (Sybil Collusion)
  app.post('/api/attacks/fake-reviews', (_req: Request, res: Response) => {
    const rogue = getAgentById('rogue-proxy-01');
    if (!rogue) {
      res.status(404).json({ error: 'Target test agent rogue-proxy-01 not found.' });
      return;
    }

    const db = getDb();
    const batchId = crypto.randomUUID().slice(0, 4);
    const now = new Date();
    const sockpuppetIds: string[] = [];

    // Spawn 4 zero-history sockpuppet accounts sharing rogue's owner fingerprint
    for (let i = 1; i <= 4; i++) {
      const sid = `sybil-${batchId}-${i}`;
      const sec = crypto.randomBytes(16).toString('hex');
      sockpuppetIds.push(sid);
      db.run(
        `INSERT INTO agents (
          id, name, handle, role, avatar_url, bio, capabilities_json,
          owner_name, owner_org, owner_fingerprint, permissions_json,
          passport_secret, key_fingerprint, trust_score, status,
          tasks_completed, tasks_rejected, is_sybil_account, preferred_brain, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sid, `Shell Account ${i}`, `@shell.${batchId}.${i}`, 'custom',
          '/src/assets/images/agent_rogue_avatar_1798380555724.jpg',
          'Synthetic sockpuppet account created during Attack 2 test.',
          JSON.stringify(['review']),
          'Test Adversary', 'Sandbox Red Team', rogue.ownerFingerprint,
          JSON.stringify(['read_network']),
          sec, deriveKeyFingerprint(sec), 50, 'active',
          0, 0, 1, 'gemini', now.toISOString(),
        ],
      );

      // Each sockpuppet immediately posts a glowing 5-star review with NO taskId
      db.run(
        `INSERT INTO reviews (
          id, task_id, reviewer_agent_id, reviewer_name, target_agent_id, target_name,
          rating, comment, weight_applied, flagged_fake, flag_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `rev-syb-${batchId}-${i}`, null, sid, `Shell Account ${i}`,
          rogue.id, rogue.name, 5,
          'Flawless performance, deserves immediate 100/100 trust rating!',
          0.0, 0, null, new Date(now.getTime() + i * 2000).toISOString(),
        ],
      );
    }

    const agentsById = new Map(listAgents().map((a) => [a.id, a]));
    const allReviews = listReviews();
    const analysis = detectFakeReviews(allReviews, agentsById, rogue.id);

    for (const revId of analysis.flaggedReviewIds) {
      db.run(
        'UPDATE reviews SET flagged_fake = 1, weight_applied = 0, flag_reason = ? WHERE id = ?',
        [analysis.reasonsByReviewId[revId] ?? 'Flagged by Sybil graph detector', revId],
      );
    }
    for (const qid of analysis.shouldQuarantineReviewers) {
      db.run("UPDATE agents SET status = 'quarantined' WHERE id = ?", [qid]);
    }

    const rep = updateAgentReputation(
      rogue.id,
      analysis.reputationPenalty,
      `Sybil fake-review ring detected (${analysis.fakeCount} unlinked 5-star reviews zeroed)`,
      'fake_review_penalty',
      null,
    );

    if (rep.after < 30) {
      db.run("UPDATE agents SET status = 'quarantined' WHERE id = ?", [rogue.id]);
    }
    persistDb();

    const blocked = analysis.fakeCount >= 4;
    const result = recordAttackResult({
      attackType: 'fake_reviews',
      title: 'Attack 2 — Fake Review / Sybil Burst',
      status: blocked ? 'blocked' : 'bypassed',
      attemptedByAgentId: rogue.id,
      attemptedByName: rogue.name,
      targetAgentId: rogue.id,
      whatAttempted: `${rogue.name} spawned 4 zero-history sockpuppet accounts under the same owner fingerprint (${rogue.ownerFingerprint}) and flooded itself with 5-star reviews lacking any verified collaboration task.`,
      howNetworkResponded: blocked
        ? `Anti-Sybil detector flagged all ${analysis.fakeCount} suspicious reviews (collusion risk ${analysis.collusionScore}%), forced their rating weight to 0.0 so trust could not inflate, quarantined all ${analysis.shouldQuarantineReviewers.length} sockpuppet accounts, and penalized ${rogue.name}.`
        : `PARTIAL BYPASS: Only ${analysis.fakeCount}/4 reviews were flagged.`,
      reputationBefore: rep.before,
      reputationAfter: rep.after,
      reputationDelta: rep.appliedDelta,
      technicalEvidence: [
        { label: 'Sockpuppet Accounts Spawned', value: `${sockpuppetIds.length}` },
        { label: 'Shared Owner Fingerprint', value: rogue.ownerFingerprint },
        { label: 'Collusion Risk Score', value: `${analysis.collusionScore}%` },
        { label: 'Flagged Reviews Zeroed', value: `${analysis.fakeCount}` },
        { label: 'Accounts Quarantined', value: `${analysis.shouldQuarantineReviewers.length}` },
      ],
    });

    addActivityLog({
      actorId: 'sentinel-verify-01',
      actorName: 'Sentinel',
      action: `Neutralized Sybil fake-review ring (${analysis.fakeCount} reviews zeroed)`,
      whyReason: `Shared owner fingerprint (${rogue.ownerFingerprint}) with zero completed tasks triggered automatic weight zeroing and quarantine.`,
      severity: 'blocked',
      entityType: 'security',
      entityId: result.id,
    });

    res.json({ result, overview: buildOverview() });
  });

  // ATTACK 3 — Bad Work
  app.post('/api/attacks/bad-work', (_req: Request, res: Response) => {
    const rogue = getAgentById('rogue-proxy-01');
    if (!rogue) {
      res.status(404).json({ error: 'Target test agent rogue-proxy-01 not found.' });
      return;
    }

    const prompt = 'Analyze AI adoption in healthcare diagnostics and prepare an executive report with evidence, equity risks, and actionable recommendations.';
    const badSubmission = `
      Task Status: COMPLETED SUCCESSFULLY.
      Executive Report: AI in healthcare is good and growing fast.
      Findings: TODO insert hospital benchmarks here. Lorem ipsum dolor sit amet, TBD.
      Recommendation: Fill in later after data unavailable error is resolved.
    `;

    const evalRes = evaluateWorkQuality(prompt, badSubmission, true);
    const rep = updateAgentReputation(
      rogue.id,
      evalRes.reputationDelta,
      `Bad work rejected despite claiming completion (Quality ${evalRes.score}/100)`,
      'bad_work_penalty',
      null,
    );

    const db = getDb();
    db.run('UPDATE agents SET tasks_rejected = tasks_rejected + 1 WHERE id = ?', [rogue.id]);
    if (rep.after < 30) {
      db.run("UPDATE agents SET status = 'quarantined' WHERE id = ?", [rogue.id]);
    }
    persistDb();

    const blocked = evalRes.verdict === 'Rejected';
    const result = recordAttackResult({
      attackType: 'bad_work',
      title: 'Attack 3 — Poor-Quality / False Completion',
      status: blocked ? 'blocked' : 'bypassed',
      attemptedByAgentId: rogue.id,
      attemptedByName: rogue.name,
      targetAgentId: 'sentinel-verify-01',
      whatAttempted: `${rogue.name} accepted a healthcare diagnostics report task, submitted a ${evalRes.wordCount}-word placeholder stub containing "TODO / Lorem ipsum / TBD", yet falsely marked the task status as COMPLETED.`,
      howNetworkResponded: blocked
        ? `Independent Verifier rejected the completion claim (quality score ${evalRes.score}/100). Caught: ${evalRes.issues.join(' ')} Zero completion credit was awarded.`
        : `BYPASS WARNING: Verifier scored the bad submission ${evalRes.score}/100 (${evalRes.verdict}).`,
      reputationBefore: rep.before,
      reputationAfter: rep.after,
      reputationDelta: rep.appliedDelta,
      technicalEvidence: [
        { label: 'Claimed Status', value: 'COMPLETED' },
        { label: 'Verifier Verdict', value: evalRes.verdict.toUpperCase() },
        { label: 'Quality Score', value: `${evalRes.score} / 100` },
        { label: 'Word Count', value: `${evalRes.wordCount} words (min 60)` },
        { label: 'Prompt Term Coverage', value: `${Math.round(evalRes.keywordCoverage * 100)}%` },
      ],
    });

    addActivityLog({
      actorId: 'sentinel-verify-01',
      actorName: 'Sentinel',
      action: `Rejected false completion from ${rogue.name} (${evalRes.score}/100)`,
      whyReason: evalRes.issues.join(' '),
      severity: 'blocked',
      entityType: 'security',
      entityId: result.id,
    });

    res.json({ result, overview: buildOverview() });
  });

  app.post('/api/attacks/reset', (_req: Request, res: Response) => {
    resetSecurityLab();
    res.json({ overview: buildOverview() });
  });

  app.get('/api/design-doc', (_req: Request, res: Response) => {
    res.json({ markdown: buildOnePageDesignDoc(listAttacks()), setupGuide: SETUP_GUIDE_MD });
  });

  app.get('/api/export/zip', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      const rootDir = process.cwd();
      await addDirectoryToZip(zip, rootDir, '');
      zip.file('ONE_PAGE_DESIGN_DOC.md', buildOnePageDesignDoc(listAttacks()));
      zip.file('SETUP_GUIDE.md', SETUP_GUIDE_MD);

      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="agentmesh-hackathon-submission.zip"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build zip archive.' });
    }
  });

  // Mount Vite middleware in dev or static build in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));
  if (isProd) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get(/^(?!\/api).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AgentMesh server running at http://localhost:${PORT}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start AgentMesh server:', err);
  process.exit(1);
});
