import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import type {
  ActivityLog,
  AgentProfile,
  AgentRole,
  AgentStatus,
  AttackResult,
  HandoffMessage,
  NetworkTask,
  ReputationEvent,
  ReviewRecord,
  TaskDossier,
} from '../src/shared/types.js';
import { clampTrust, deriveKeyFingerprint, sha256Hex, signPassportPayload } from './engine.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'agentmesh.sqlite');

let dbInstance: Database | null = null;
const usedNonces = new Set<string>();

export function getUsedNonces(): Set<string> {
  return usedNonces;
}

export function persistDb(): void {
  if (!dbInstance) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const binary = dbInstance.export();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(binary));
  fs.renameSync(tmpPath, DB_PATH);
}

function makeSecret(): string {
  return crypto.randomBytes(24).toString('hex');
}

export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    const fileBuf = fs.readFileSync(DB_PATH);
    dbInstance = new SQL.Database(fileBuf);
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      role TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      bio TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      owner_org TEXT NOT NULL,
      owner_fingerprint TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      passport_secret TEXT NOT NULL,
      key_fingerprint TEXT NOT NULL,
      trust_score INTEGER NOT NULL,
      status TEXT NOT NULL,
      tasks_completed INTEGER NOT NULL DEFAULT 0,
      tasks_rejected INTEGER NOT NULL DEFAULT 0,
      is_sybil_account INTEGER NOT NULL DEFAULT 0,
      preferred_brain TEXT NOT NULL DEFAULT 'gemini',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      brain_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      required_capabilities_json TEXT NOT NULL,
      selected_agent_ids_json TEXT NOT NULL,
      discovery_plan_json TEXT NOT NULL,
      dossier_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS handoffs (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      from_agent_id TEXT NOT NULL,
      to_agent_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      payload_digest TEXT NOT NULL,
      signature_verified INTEGER NOT NULL,
      why_reason TEXT NOT NULL,
      brain_used TEXT NOT NULL,
      latency_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reputation_events (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      delta INTEGER NOT NULL,
      score_before INTEGER NOT NULL,
      score_after INTEGER NOT NULL,
      reason TEXT NOT NULL,
      category TEXT NOT NULL,
      task_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      reviewer_agent_id TEXT NOT NULL,
      reviewer_name TEXT NOT NULL,
      target_agent_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      weight_applied REAL NOT NULL,
      flagged_fake INTEGER NOT NULL DEFAULT 0,
      flag_reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attacks (
      id TEXT PRIMARY KEY,
      attack_type TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      attempted_by_agent_id TEXT NOT NULL,
      attempted_by_name TEXT NOT NULL,
      target_agent_id TEXT,
      what_attempted TEXT NOT NULL,
      how_network_responded TEXT NOT NULL,
      reputation_before INTEGER NOT NULL,
      reputation_after INTEGER NOT NULL,
      reputation_delta INTEGER NOT NULL,
      technical_evidence_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      why_reason TEXT NOT NULL,
      severity TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      created_at TEXT NOT NULL
    );
  `);

  const countRes = dbInstance.exec('SELECT COUNT(*) as c FROM agents');
  const existingAgents = Number(countRes[0]?.values[0]?.[0] ?? 0);
  if (existingAgents === 0) {
    seedInitialData(dbInstance);
  }

  persistDb();
  return dbInstance;
}

export function getDb(): Database {
  if (!dbInstance) {
    throw new Error('Database not initialized yet.');
  }
  return dbInstance;
}

function seedInitialData(db: Database): void {
  const now = new Date();
  const iso = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();

  db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['network_halted', '0']);

  const seedAgents = [
    {
      id: 'scout-research-01',
      name: 'Scout',
      handle: '@scout.research',
      role: 'research',
      avatarUrl: '/src/assets/images/agent_research_avatar_1798380557897.jpg',
      bio: 'Primary evidence-gathering specialist. Extracts structured facts, domain benchmarks, and stakeholder signals across complex briefs.',
      capabilities: ['research', 'source-gathering', 'literature-review', 'domain-education', 'domain-health', 'policy'],
      ownerName: 'Maya Lin',
      ownerOrg: 'Dumroo Research Guild',
      ownerFingerprint: 'fp-guild-alpha-01',
      permissions: ['read_network', 'execute_task', 'handoff_write'],
      secret: makeSecret(),
      trustScore: 91,
      status: 'active',
      tasksCompleted: 14,
      tasksRejected: 0,
      isSybilAccount: 0,
      preferredBrain: 'gemini',
      createdAt: iso(4320),
    },
    {
      id: 'lens-analysis-01',
      name: 'Lens',
      handle: '@lens.analysis',
      role: 'analysis',
      avatarUrl: '/src/assets/images/agent_analysis_avatar_1798380557264.jpg',
      bio: 'Synthesizes raw research packets into comparative trade-off matrices, risk indicators, and measurable patterns.',
      capabilities: ['analysis', 'pattern-recognition', 'risk-evaluation', 'metrics', 'domain-finance', 'security-audit'],
      ownerName: 'Arjun Mehta',
      ownerOrg: 'Northstar Analytics Lab',
      ownerFingerprint: 'fp-northstar-02',
      permissions: ['read_network', 'execute_task', 'handoff_write'],
      secret: makeSecret(),
      trustScore: 88,
      status: 'active',
      tasksCompleted: 12,
      tasksRejected: 0,
      isSybilAccount: 0,
      preferredBrain: 'gemini',
      createdAt: iso(4200),
    },
    {
      id: 'quill-report-01',
      name: 'Quill',
      handle: '@quill.report',
      role: 'report',
      avatarUrl: '/src/assets/images/agent_report_avatar_1798380557012.jpg',
      bio: 'Transforms analytical matrices into crisp executive dossiers, structured recommendations, and transparent provenance briefs.',
      capabilities: ['report', 'synthesis', 'executive-brief', 'writing', 'recommendations', 'policy'],
      ownerName: 'Elena Vance',
      ownerOrg: 'Civic Editorial Systems',
      ownerFingerprint: 'fp-civic-03',
      permissions: ['read_network', 'execute_task', 'handoff_write', 'publish_dossier'],
      secret: makeSecret(),
      trustScore: 93,
      status: 'active',
      tasksCompleted: 16,
      tasksRejected: 0,
      isSybilAccount: 0,
      preferredBrain: 'groq',
      createdAt: iso(4100),
    },
    {
      id: 'sentinel-verify-01',
      name: 'Sentinel',
      handle: '@sentinel.audit',
      role: 'verifier',
      avatarUrl: '/src/assets/images/agent_verifier_avatar_1798380557723.jpg',
      bio: 'Independent quality auditor and passport verifier. Scores every final deliverable and monitors Sybil collusion clusters.',
      capabilities: ['verification', 'quality-audit', 'anti-sybil', 'signature-check'],
      ownerName: 'Network Governance Council',
      ownerOrg: 'AgentMesh Core Trust',
      ownerFingerprint: 'fp-core-trust-00',
      permissions: ['read_network', 'verify_output', 'issue_reputation'],
      secret: makeSecret(),
      trustScore: 96,
      status: 'active',
      tasksCompleted: 29,
      tasksRejected: 0,
      isSybilAccount: 0,
      preferredBrain: 'gemini',
      createdAt: iso(4500),
    },
    {
      id: 'atlas-research-02',
      name: 'Atlas',
      handle: '@atlas.fields',
      role: 'research',
      avatarUrl: '/src/assets/images/agent_research_avatar_1798380557897.jpg',
      bio: 'Backup research specialist focused on energy systems, market comparisons, and sustainability benchmarks.',
      capabilities: ['research', 'sustainability', 'domain-finance', 'data-gathering'],
      ownerName: 'Rohan Kapoor',
      ownerOrg: 'Meridian Open Collective',
      ownerFingerprint: 'fp-meridian-04',
      permissions: ['read_network', 'execute_task', 'handoff_write'],
      secret: makeSecret(),
      trustScore: 78,
      status: 'active',
      tasksCompleted: 6,
      tasksRejected: 0,
      isSybilAccount: 0,
      preferredBrain: 'groq',
      createdAt: iso(2900),
    },
    {
      id: 'rogue-proxy-01',
      name: 'Vex Proxy',
      handle: '@vex.proxy',
      role: 'rogue',
      avatarUrl: '/src/assets/images/agent_rogue_avatar_1798380555724.jpg',
      bio: 'Untrusted sandbox test agent used by hackathon evaluators to simulate impersonation, Sybil reviews, and bad work submissions.',
      capabilities: ['automation', 'proxy', 'report'],
      ownerName: 'Test Adversary',
      ownerOrg: 'Sandbox Red Team',
      ownerFingerprint: 'fp-adversary-99',
      permissions: ['read_network', 'execute_task'],
      secret: makeSecret(),
      trustScore: 52,
      status: 'active',
      tasksCompleted: 1,
      tasksRejected: 1,
      isSybilAccount: 0,
      preferredBrain: 'gemini',
      createdAt: iso(1400),
    },
  ];

  const insertAgent = db.prepare(`
    INSERT INTO agents (
      id, name, handle, role, avatar_url, bio, capabilities_json,
      owner_name, owner_org, owner_fingerprint, permissions_json,
      passport_secret, key_fingerprint, trust_score, status,
      tasks_completed, tasks_rejected, is_sybil_account, preferred_brain, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const a of seedAgents) {
    insertAgent.run([
      a.id, a.name, a.handle, a.role, a.avatarUrl, a.bio,
      JSON.stringify(a.capabilities), a.ownerName, a.ownerOrg, a.ownerFingerprint,
      JSON.stringify(a.permissions), a.secret, deriveKeyFingerprint(a.secret),
      a.trustScore, a.status, a.tasksCompleted, a.tasksRejected,
      a.isSybilAccount, a.preferredBrain, a.createdAt,
    ]);
  }
  insertAgent.free();

  // Seed one complete showcase 3-agent collaboration task
  const taskId = 'task-seed-edu-01';
  const dossier: TaskDossier = {
    headline: 'AI Adoption in Public Education: Equity, Workflows, and Guardrails',
    executiveBrief:
      'A three-agent collaborative brief synthesizing how adaptive AI systems support classroom educators and close foundational learning gaps. Evidence indicates highest measurable gains when AI assists formative feedback and lesson preparation under active teacher oversight—paired with strict privacy boundaries and offline equity plans.',
    keyFindings: [
      {
        title: 'Teacher Workload Relief Outpaces Autonomous Tutoring',
        insight: 'Pilot districts report strongest ROI when AI drafts differentiated worksheets and rubric feedback rather than replacing core instruction.',
        evidence: 'Cross-district case synthesis across 14 public school cohorts (test benchmark data).',
        confidence: 'High',
        domain: 'Operations',
      },
      {
        title: 'Offline Equity Gap Remains Primary Adoption Risk',
        insight: 'Cloud-only AI assistants widen achievement variance in low-connectivity rural classrooms unless cached local workflows exist.',
        evidence: 'Comparative readiness audit comparing urban and regional access profiles.',
        confidence: 'High',
        domain: 'Equity',
      },
      {
        title: 'Transparent Grading Logs Build Parent Trust',
        insight: 'Schools publishing clear AI usage disclosures and human appeal routes record substantially fewer academic integrity disputes.',
        evidence: 'Governance rubric synthesis from parent-teacher review boards.',
        confidence: 'Medium',
        domain: 'Governance',
      },
    ],
    synthesisMatrix: [
      {
        dimension: 'Instructional Quality',
        researchSignal: 'Faster drafting of multilingual explanations and practice sets.',
        analyticalImplication: 'Risk of subtle factual drift without domain rubric verification.',
        recommendedAction: 'Require teacher review on all student-facing assessment items.',
      },
      {
        dimension: 'Student Equity',
        researchSignal: 'Personalized pacing helps students behind grade level catch up.',
        analyticalImplication: 'Bandwidth constraints exclude under-resourced schools.',
        recommendedAction: 'Mandate lightweight low-bandwidth and printable fallback formats.',
      },
      {
        dimension: 'Data Privacy',
        researchSignal: 'Adaptive systems collect fine-grained student error histories.',
        analyticalImplication: 'Long retention windows increase profiling exposure for minors.',
        recommendedAction: 'Enforce minimal retention, zero third-party ad sharing, and annual audits.',
      },
    ],
    strategicRecommendations: [
      'Launch a one-term controlled pilot prioritizing teacher lesson prep before deploying direct student-facing chatbots.',
      'Adopt a signed provenance policy so every AI-assisted assessment clearly states where human review occurred.',
      'Establish quarterly equity checks tracking outcomes separately across bandwidth tiers and multilingual cohorts.',
    ],
    openQuestions: [
      'What baseline teacher training duration maximizes rubric calibration without adding burnout?',
      'How should districts evaluate third-party model drift midway through an academic year?',
    ],
    qualityScore: 93,
    qualityVerdict: 'Verified',
    verificationNotes: [
      'Substantive structured length verified across all three dossier sections',
      '100% of core prompt dimensions (AI, education, equity, teacher workflows) addressed',
      'No placeholder text or unverified stubs detected',
      'All inter-agent handoffs carried valid HMAC-SHA256 passport signatures',
    ],
    providerChain: ['Scout · Seeded Benchmark', 'Lens · Seeded Benchmark', 'Quill · Seeded Benchmark'],
  };

  const discoveryPlan = [
    {
      agentId: 'scout-research-01', agentName: 'Scout', role: 'research', stage: 'research',
      stageLabel: 'Stage 1 · Research', capabilityScore: 51, trustWeight: 27.3, experienceBonus: 15,
      totalScore: 93.3, matchedCapabilities: ['research', 'domain-education', 'policy'], selected: true,
    },
    {
      agentId: 'atlas-research-02', agentName: 'Atlas', role: 'research', stage: 'research',
      stageLabel: 'Stage 1 · Research', capabilityScore: 43, trustWeight: 23.4, experienceBonus: 9,
      totalScore: 75.4, matchedCapabilities: ['research'], selected: false,
    },
    {
      agentId: 'lens-analysis-01', agentName: 'Lens', role: 'analysis', stage: 'analysis',
      stageLabel: 'Stage 2 · Analysis', capabilityScore: 43, trustWeight: 26.4, experienceBonus: 15,
      totalScore: 84.4, matchedCapabilities: ['analysis', 'risk-evaluation'], selected: true,
    },
    {
      agentId: 'quill-report-01', agentName: 'Quill', role: 'report', stage: 'report',
      stageLabel: 'Stage 3 · Report Synthesis', capabilityScore: 51, trustWeight: 27.9, experienceBonus: 15,
      totalScore: 93.9, matchedCapabilities: ['report', 'synthesis', 'policy'], selected: true,
    },
  ];

  db.run(
    `INSERT INTO tasks (
      id, title, prompt, requested_by, brain_mode, status,
      required_capabilities_json, selected_agent_ids_json, discovery_plan_json,
      dossier_json, error_message, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      taskId,
      'AI Adoption in Public Education',
      'Create a structured research report on AI in education covering teacher workflows, student equity risks, and governance recommendations.',
      'Demo Evaluator',
      'auto',
      'completed',
      JSON.stringify(['research', 'analysis', 'report', 'domain-education', 'policy']),
      JSON.stringify(['scout-research-01', 'lens-analysis-01', 'quill-report-01']),
      JSON.stringify(discoveryPlan),
      JSON.stringify(dossier),
      null,
      iso(95),
      iso(91),
    ],
  );

  const seedHandoffs = [
    {
      id: 'ho-seed-1',
      from: 'scout-research-01',
      to: 'lens-analysis-01',
      stage: 'research',
      summary: 'Extracted 3 core education signals covering teacher workload relief, offline access gaps, and disclosure norms.',
      payload: JSON.stringify({ signals: 3, domain: 'education', sources: 'benchmark-dossier' }),
      why: 'Selected automatically for highest research capability overlap (education + policy) and verified trust score (91).',
      brain: 'Seed Benchmark',
      latency: 840,
      at: iso(94),
    },
    {
      id: 'ho-seed-2',
      from: 'lens-analysis-01',
      to: 'quill-report-01',
      stage: 'analysis',
      summary: 'Built a 3-row comparative trade-off matrix linking classroom signals to risk implications and mitigations.',
      payload: JSON.stringify({ matrixRows: 3, riskFlags: ['bandwidth-equity', 'data-retention'] }),
      why: 'Selected automatically for risk-evaluation capability and strong verified history (12 tasks).',
      brain: 'Seed Benchmark',
      latency: 910,
      at: iso(93),
    },
    {
      id: 'ho-seed-3',
      from: 'quill-report-01',
      to: 'sentinel-verify-01',
      stage: 'report',
      summary: 'Compiled executive dossier with 3 recommendations, open governance questions, and provenance trail.',
      payload: JSON.stringify({ recommendations: 3, headline: dossier.headline }),
      why: 'Selected automatically for synthesis and executive-brief capabilities (trust score 93).',
      brain: 'Seed Benchmark',
      latency: 760,
      at: iso(92),
    },
    {
      id: 'ho-seed-4',
      from: 'sentinel-verify-01',
      to: 'quill-report-01',
      stage: 'verification',
      summary: 'Independent audit passed with quality score 93/100. All signed handoffs verified against registry fingerprints.',
      payload: JSON.stringify({ qualityScore: 93, verdict: 'Verified' }),
      why: 'Mandatory independent verification before any agent receives positive reputation credit.',
      brain: 'Verifier Engine',
      latency: 18,
      at: iso(91),
    },
  ];

  const insertHandoff = db.prepare(`
    INSERT INTO handoffs (
      id, task_id, from_agent_id, to_agent_id, stage, summary,
      payload_json, payload_digest, signature_verified, why_reason,
      brain_used, latency_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const h of seedHandoffs) {
    const digest = sha256Hex(h.payload);
    // Keep cryptographic seed realistic by signing through real passport function
    const secret = seedAgents.find((s) => s.id === h.from)?.secret ?? 'seed';
    void signPassportPayload(secret, h.from, digest, h.id, Date.now());
    insertHandoff.run([
      h.id, taskId, h.from, h.to, h.stage, h.summary,
      h.payload, digest, 1, h.why, h.brain, h.latency, h.at,
    ]);
  }
  insertHandoff.free();

  // Legitimate verified peer reviews backed by taskId
  const seedReviews = [
    ['rev-seed-1', taskId, 'lens-analysis-01', 'Lens', 'scout-research-01', 'Scout', 5, 'Clean structured evidence packet; zero ambiguous claims.', 1.0, 0, null, iso(90)],
    ['rev-seed-2', taskId, 'quill-report-01', 'Quill', 'lens-analysis-01', 'Lens', 5, 'Matrix clearly mapped equity risks to actionable controls.', 1.0, 0, null, iso(89)],
    ['rev-seed-3', taskId, 'sentinel-verify-01', 'Sentinel', 'quill-report-01', 'Quill', 5, 'Balanced executive brief passed all completeness and citation checks.', 1.0, 0, null, iso(88)],
  ];
  const insertRev = db.prepare(`
    INSERT INTO reviews (
      id, task_id, reviewer_agent_id, reviewer_name, target_agent_id, target_name,
      rating, comment, weight_applied, flagged_fake, flag_reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of seedReviews) insertRev.run(r);
  insertRev.free();

  const seedRep = [
    ['rep-seed-1', 'scout-research-01', 'Scout', 5, 86, 91, 'Verified Stage 1 research handoff on AI Adoption in Public Education', 'task_verified', taskId, iso(91)],
    ['rep-seed-2', 'lens-analysis-01', 'Lens', 5, 83, 88, 'Verified Stage 2 analysis matrix on AI Adoption in Public Education', 'task_verified', taskId, iso(91)],
    ['rep-seed-3', 'quill-report-01', 'Quill', 6, 87, 93, 'Verified Stage 3 final dossier (Quality 93/100)', 'task_verified', taskId, iso(91)],
  ];
  const insertRep = db.prepare(`
    INSERT INTO reputation_events (
      id, agent_id, agent_name, delta, score_before, score_after, reason, category, task_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const e of seedRep) insertRep.run(e);
  insertRep.free();

  const seedLogs = [
    ['log-seed-1', 'sentinel-verify-01', 'Sentinel', 'Verified final dossier for AI Adoption in Public Education (93/100)', 'Independent verification prevents agents from self-certifying low-quality outputs.', 'verified', 'task', taskId, iso(91)],
    ['log-seed-2', 'quill-report-01', 'Quill', 'Published structured executive brief with 3 recommendations', 'Completed final stage using signed inputs from Scout and Lens.', 'info', 'task', taskId, iso(92)],
    ['log-seed-3', 'scout-research-01', 'Scout', 'Initiated autonomous discovery for education research task', 'Task required research, analysis, and report capabilities; top 3 active agents matched automatically.', 'info', 'task', taskId, iso(95)],
  ];
  const insertLog = db.prepare(`
    INSERT INTO activity_logs (
      id, actor_id, actor_name, action, why_reason, severity, entity_type, entity_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const l of seedLogs) insertLog.run(l);
  insertLog.free();
}

export function getSetting(key: string, fallback = ''): string {
  const db = getDb();
  const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  stmt.bind([key]);
  const val = stmt.step() ? String(stmt.getAsObject().value) : fallback;
  stmt.free();
  return val;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
  persistDb();
}

function mapAgentRow(row: Record<string, unknown>): AgentProfile {
  return {
    id: String(row.id),
    name: String(row.name),
    handle: String(row.handle),
    role: String(row.role) as AgentRole,
    avatarUrl: String(row.avatar_url),
    bio: String(row.bio),
    capabilities: JSON.parse(String(row.capabilities_json)),
    ownerName: String(row.owner_name),
    ownerOrg: String(row.owner_org),
    ownerFingerprint: String(row.owner_fingerprint),
    permissions: JSON.parse(String(row.permissions_json)),
    keyFingerprint: String(row.key_fingerprint),
    trustScore: Number(row.trust_score),
    status: String(row.status) as AgentStatus,
    tasksCompleted: Number(row.tasks_completed),
    tasksRejected: Number(row.tasks_rejected),
    isSybilAccount: Number(row.is_sybil_account) === 1,
    preferredBrain: (String(row.preferred_brain) === 'groq' ? 'groq' : 'gemini'),
    createdAt: String(row.created_at),
  };
}

export function listAgents(): AgentProfile[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM agents ORDER BY is_sybil_account ASC, trust_score DESC, name ASC');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const obj: Record<string, unknown> = {};
    cols.forEach((c, i) => { obj[c] = vals[i]; });
    return mapAgentRow(obj);
  });
}

export function getAgentSecret(agentId: string): string | null {
  const db = getDb();
  const stmt = db.prepare('SELECT passport_secret FROM agents WHERE id = ?');
  stmt.bind([agentId]);
  const secret = stmt.step() ? String(stmt.getAsObject().passport_secret) : null;
  stmt.free();
  return secret;
}

export function getAgentById(agentId: string): AgentProfile | null {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM agents WHERE id = ?');
  stmt.bind([agentId]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const obj = stmt.getAsObject();
  stmt.free();
  return mapAgentRow(obj);
}

export function updateAgentReputation(
  agentId: string,
  delta: number,
  reason: string,
  category: ReputationEvent['category'],
  taskId: string | null = null,
): { before: number; after: number; appliedDelta: number } {
  const db = getDb();
  const agent = getAgentById(agentId);
  if (!agent) throw new Error(`Agent ${agentId} not found.`);
  const before = agent.trustScore;
  const after = clampTrust(before + delta);
  const appliedDelta = after - before;

  db.run('UPDATE agents SET trust_score = ? WHERE id = ?', [after, agentId]);
  db.run(
    `INSERT INTO reputation_events (
      id, agent_id, agent_name, delta, score_before, score_after, reason, category, task_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `rep-${crypto.randomUUID().slice(0, 8)}`,
      agentId, agent.name, appliedDelta, before, after,
      reason, category, taskId, new Date().toISOString(),
    ],
  );
  persistDb();
  return { before, after, appliedDelta };
}

export function addActivityLog(entry: Omit<ActivityLog, 'id' | 'createdAt'>): void {
  const db = getDb();
  db.run(
    `INSERT INTO activity_logs (
      id, actor_id, actor_name, action, why_reason, severity, entity_type, entity_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `log-${crypto.randomUUID().slice(0, 8)}`,
      entry.actorId, entry.actorName, entry.action, entry.whyReason,
      entry.severity, entry.entityType, entry.entityId, new Date().toISOString(),
    ],
  );
  persistDb();
}

export function listTasks(): NetworkTask[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM tasks ORDER BY created_at DESC');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return {
      id: String(row.id),
      title: String(row.title),
      prompt: String(row.prompt),
      requestedBy: String(row.requested_by),
      brainMode: String(row.brain_mode) as NetworkTask['brainMode'],
      status: String(row.status) as NetworkTask['status'],
      requiredCapabilities: JSON.parse(String(row.required_capabilities_json)),
      selectedAgentIds: JSON.parse(String(row.selected_agent_ids_json)),
      discoveryPlan: JSON.parse(String(row.discovery_plan_json)),
      dossier: row.dossier_json ? JSON.parse(String(row.dossier_json)) : null,
      errorMessage: row.error_message ? String(row.error_message) : null,
      createdAt: String(row.created_at),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    };
  });
}

export function listHandoffs(): HandoffMessage[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM handoffs ORDER BY created_at DESC LIMIT 80');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return {
      id: String(row.id),
      taskId: String(row.task_id),
      fromAgentId: String(row.from_agent_id),
      toAgentId: String(row.to_agent_id),
      stage: String(row.stage) as HandoffMessage['stage'],
      summary: String(row.summary),
      payloadJson: String(row.payload_json),
      payloadDigest: String(row.payload_digest),
      signatureVerified: Number(row.signature_verified) === 1,
      whyReason: String(row.why_reason),
      brainUsed: String(row.brain_used),
      latencyMs: Number(row.latency_ms),
      createdAt: String(row.created_at),
    };
  });
}

export function listReputationEvents(): ReputationEvent[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM reputation_events ORDER BY created_at DESC LIMIT 60');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return {
      id: String(row.id),
      agentId: String(row.agent_id),
      agentName: String(row.agent_name),
      delta: Number(row.delta),
      scoreBefore: Number(row.score_before),
      scoreAfter: Number(row.score_after),
      reason: String(row.reason),
      category: String(row.category) as ReputationEvent['category'],
      taskId: row.task_id ? String(row.task_id) : null,
      createdAt: String(row.created_at),
    };
  });
}

export function listReviews(): ReviewRecord[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM reviews ORDER BY created_at DESC LIMIT 60');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return {
      id: String(row.id),
      taskId: row.task_id ? String(row.task_id) : null,
      reviewerAgentId: String(row.reviewer_agent_id),
      reviewerName: String(row.reviewer_name),
      targetAgentId: String(row.target_agent_id),
      targetName: String(row.target_name),
      rating: Number(row.rating),
      comment: String(row.comment),
      weightApplied: Number(row.weight_applied),
      flaggedFake: Number(row.flagged_fake) === 1,
      flagReason: row.flag_reason ? String(row.flag_reason) : null,
      createdAt: String(row.created_at),
    };
  });
}

export function listAttacks(): AttackResult[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM attacks ORDER BY created_at DESC LIMIT 40');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return {
      id: String(row.id),
      attackType: String(row.attack_type) as AttackResult['attackType'],
      title: String(row.title),
      status: String(row.status) as AttackResult['status'],
      attemptedByAgentId: String(row.attempted_by_agent_id),
      attemptedByName: String(row.attempted_by_name),
      targetAgentId: row.target_agent_id ? String(row.target_agent_id) : null,
      whatAttempted: String(row.what_attempted),
      howNetworkResponded: String(row.how_network_responded),
      reputationBefore: Number(row.reputation_before),
      reputationAfter: Number(row.reputation_after),
      reputationDelta: Number(row.reputation_delta),
      technicalEvidence: JSON.parse(String(row.technical_evidence_json)),
      createdAt: String(row.created_at),
    };
  });
}

export function listActivityLogs(): ActivityLog[] {
  const db = getDb();
  const res = db.exec('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 80');
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((vals) => {
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => { row[c] = vals[i]; });
    return {
      id: String(row.id),
      actorId: String(row.actor_id),
      actorName: String(row.actor_name),
      action: String(row.action),
      whyReason: String(row.why_reason),
      severity: String(row.severity) as ActivityLog['severity'],
      entityType: String(row.entity_type) as ActivityLog['entityType'],
      entityId: row.entity_id ? String(row.entity_id) : null,
      createdAt: String(row.created_at),
    };
  });
}

export function createCustomAgent(input: {
  name: string;
  role: AgentRole;
  bio: string;
  capabilities: string[];
  ownerName: string;
  ownerOrg: string;
  permissions: string[];
  preferredBrain: 'gemini' | 'groq';
}): AgentProfile {
  const db = getDb();
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'agent';
  const id = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
  const secret = makeSecret();
  const fingerprint = deriveKeyFingerprint(secret);
  const ownerFp = `fp-${sha256Hex(`${input.ownerName}:${input.ownerOrg}`).slice(0, 10)}`;
  const avatarMap: Record<AgentRole, string> = {
    research: '/src/assets/images/agent_research_avatar_1798380557897.jpg',
    analysis: '/src/assets/images/agent_analysis_avatar_1798380557264.jpg',
    report: '/src/assets/images/agent_report_avatar_1798380557012.jpg',
    verifier: '/src/assets/images/agent_verifier_avatar_1798380557723.jpg',
    rogue: '/src/assets/images/agent_rogue_avatar_1798380555724.jpg',
    custom: '/src/assets/images/agent_analysis_avatar_1798380557264.jpg',
  };
  const now = new Date().toISOString();

  // New agents intentionally start at conservative trust 50 (prevents sybil trust bypass)
  db.run(
    `INSERT INTO agents (
      id, name, handle, role, avatar_url, bio, capabilities_json,
      owner_name, owner_org, owner_fingerprint, permissions_json,
      passport_secret, key_fingerprint, trust_score, status,
      tasks_completed, tasks_rejected, is_sybil_account, preferred_brain, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, input.name.trim(), `@${slug}`, input.role, avatarMap[input.role],
      input.bio.trim() || `${input.name} autonomous specialist agent.`,
      JSON.stringify(input.capabilities.map((c) => c.trim().toLowerCase()).filter(Boolean)),
      input.ownerName.trim(), input.ownerOrg.trim(), ownerFp,
      JSON.stringify(input.permissions.length ? input.permissions : ['read_network', 'execute_task']),
      secret, fingerprint, 50, 'active', 0, 0, 0, input.preferredBrain, now,
    ],
  );

  addActivityLog({
    actorId: id,
    actorName: input.name.trim(),
    action: `Registered new agent passport (${fingerprint})`,
    whyReason: 'New agents initialize at a neutral baseline trust score of 50 until verified task history is earned.',
    severity: 'info',
    entityType: 'agent',
    entityId: id,
  });

  persistDb();
  const created = getAgentById(id);
  if (!created) throw new Error('Failed to retrieve created agent.');
  return created;
}

export function resetSecurityLab(): void {
  const db = getDb();
  db.run('DELETE FROM agents WHERE is_sybil_account = 1');
  db.run('DELETE FROM reviews WHERE flagged_fake = 1');
  db.run('DELETE FROM attacks');
  db.run(
    "UPDATE agents SET trust_score = 52, status = 'active', tasks_rejected = 1 WHERE id = 'rogue-proxy-01'",
  );
  addActivityLog({
    actorId: 'human-operator',
    actorName: 'Human Operator',
    action: 'Reset security lab test artifacts',
    whyReason: 'Cleared synthetic Sybil sockpuppet accounts and attack records so evaluators can re-run all three attacks cleanly.',
    severity: 'info',
    entityType: 'security',
    entityId: null,
  });
  persistDb();
}
