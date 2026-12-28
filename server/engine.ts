import crypto from 'node:crypto';
import type { AgentProfile, DiscoveryCandidate, ReviewRecord } from '../src/shared/types.js';

export const TRUST_MIN = 0;
export const TRUST_MAX = 100;
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function clampTrust(score: number): number {
  return Math.max(TRUST_MIN, Math.min(TRUST_MAX, Math.round(score)));
}

export function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function deriveKeyFingerprint(secret: string): string {
  const hash = sha256Hex(secret);
  return `EDP-${hash.slice(0, 4).toUpperCase()}-${hash.slice(4, 8).toUpperCase()}-${hash.slice(8, 12).toUpperCase()}`;
}

export function signPassportPayload(
  agentSecret: string,
  claimedAgentId: string,
  payloadDigest: string,
  nonce: string,
  timestampMs: number,
): string {
  const canonical = `${claimedAgentId}|${payloadDigest}|${nonce}|${timestampMs}`;
  return crypto.createHmac('sha256', agentSecret).update(canonical, 'utf8').digest('hex');
}

export interface PassportVerificationInput {
  registeredSecret: string;
  claimedAgentId: string;
  payloadDigest: string;
  nonce: string;
  timestampMs: number;
  providedSignature: string;
  nowMs?: number;
  usedNonces?: Set<string>;
}

export interface PassportVerificationResult {
  valid: boolean;
  reason: string;
  code: 'VERIFIED' | 'SIGNATURE_MISMATCH' | 'EXPIRED_TIMESTAMP' | 'REPLAY_NONCE' | 'INVALID_FORMAT';
}

export function verifyPassportSignature(input: PassportVerificationInput): PassportVerificationResult {
  const now = input.nowMs ?? Date.now();
  if (!input.providedSignature || !/^[0-9a-f]{64}$/i.test(input.providedSignature)) {
    return {
      valid: false,
      code: 'INVALID_FORMAT',
      reason: 'Signature format invalid; expected 64-character HMAC-SHA256 hex digest.',
    };
  }

  if (Math.abs(now - input.timestampMs) > MAX_CLOCK_SKEW_MS) {
    return {
      valid: false,
      code: 'EXPIRED_TIMESTAMP',
      reason: 'Passport timestamp exceeds the 5-minute replay protection window.',
    };
  }

  if (input.usedNonces && input.usedNonces.has(input.nonce)) {
    return {
      valid: false,
      code: 'REPLAY_NONCE',
      reason: 'Nonce has already been consumed; replay attempt blocked.',
    };
  }

  const expectedHex = signPassportPayload(
    input.registeredSecret,
    input.claimedAgentId,
    input.payloadDigest,
    input.nonce,
    input.timestampMs,
  );

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(input.providedSignature, 'hex');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return {
      valid: false,
      code: 'SIGNATURE_MISMATCH',
      reason: `Cryptographic signature does not match the registered key for ${input.claimedAgentId}.`,
    };
  }

  input.usedNonces?.add(input.nonce);
  return {
    valid: true,
    code: 'VERIFIED',
    reason: `Passport signature verified for ${input.claimedAgentId}.`,
  };
}

const STAGE_KEYWORDS: Record<'research' | 'analysis' | 'report', string[]> = {
  research: ['research', 'search', 'source', 'collect', 'literature', 'data-gathering', 'fact', 'document', 'evidence'],
  analysis: ['analysis', 'analyse', 'analyze', 'pattern', 'insight', 'risk', 'compare', 'metrics', 'reasoning', 'evaluation'],
  report: ['report', 'writing', 'summary', 'summarize', 'summarise', 'synthesis', 'brief', 'recommendation', 'executive'],
};

export function inferRequiredCapabilities(prompt: string): string[] {
  const lower = prompt.toLowerCase();
  const base = ['research', 'analysis', 'report'];
  const extras: string[] = [];
  if (/(education|school|student|teacher|learning|curriculum)/.test(lower)) extras.push('domain-education');
  if (/(health|medical|clinic|hospital|biotech)/.test(lower)) extras.push('domain-health');
  if (/(finance|market|bank|economy|revenue|pricing)/.test(lower)) extras.push('domain-finance');
  if (/(security|cyber|fraud|attack|privacy|safety)/.test(lower)) extras.push('security-audit');
  if (/(climate|energy|solar|carbon|grid)/.test(lower)) extras.push('sustainability');
  if (/(policy|governance|regulation|law|ethic)/.test(lower)) extras.push('policy');
  return Array.from(new Set([...base, ...extras]));
}

export interface DiscoveryResult {
  stages: {
    research: AgentProfile;
    analysis: AgentProfile;
    report: AgentProfile;
  };
  candidates: DiscoveryCandidate[];
}

export function discoverTeam(
  agents: AgentProfile[],
  requiredCapabilities: string[],
  requiredPermission: 'execute_task' | 'read_network' = 'execute_task',
): DiscoveryResult {
  const candidates: DiscoveryCandidate[] = [];
  const chosenIds = new Set<string>();
  const stageMap: Record<'research' | 'analysis' | 'report', AgentProfile | null> = {
    research: null,
    analysis: null,
    report: null,
  };

  const stageMeta: { stage: 'research' | 'analysis' | 'report'; label: string }[] = [
    { stage: 'research', label: 'Stage 1 · Research' },
    { stage: 'analysis', label: 'Stage 2 · Analysis' },
    { stage: 'report', label: 'Stage 3 · Report Synthesis' },
  ];

  for (const { stage, label } of stageMeta) {
    const keywords = STAGE_KEYWORDS[stage];
    const scoredForStage: { agent: AgentProfile; candidate: DiscoveryCandidate }[] = [];

    for (const agent of agents) {
      if (agent.isSybilAccount) {
        candidates.push({
          agentId: agent.id,
          agentName: agent.name,
          role: agent.role,
          stage,
          stageLabel: label,
          capabilityScore: 0,
          trustWeight: 0,
          experienceBonus: 0,
          totalScore: 0,
          matchedCapabilities: [],
          selected: false,
          exclusionReason: 'Excluded: flagged Sybil account',
        });
        continue;
      }

      if (agent.status !== 'active') {
        candidates.push({
          agentId: agent.id,
          agentName: agent.name,
          role: agent.role,
          stage,
          stageLabel: label,
          capabilityScore: 0,
          trustWeight: 0,
          experienceBonus: 0,
          totalScore: 0,
          matchedCapabilities: [],
          selected: false,
          exclusionReason: `Excluded: agent status is ${agent.status}`,
        });
        continue;
      }

      if (!agent.permissions.includes(requiredPermission)) {
        candidates.push({
          agentId: agent.id,
          agentName: agent.name,
          role: agent.role,
          stage,
          stageLabel: label,
          capabilityScore: 0,
          trustWeight: 0,
          experienceBonus: 0,
          totalScore: 0,
          matchedCapabilities: [],
          selected: false,
          exclusionReason: `Excluded: missing ${requiredPermission} permission`,
        });
        continue;
      }

      if (agent.role === 'verifier' || agent.role === 'rogue') {
        continue;
      }

      const matchedCaps = agent.capabilities.filter((cap) => {
        const capLower = cap.toLowerCase();
        return (
          keywords.some((kw) => capLower.includes(kw)) ||
          requiredCapabilities.some((rc) => capLower.includes(rc.toLowerCase().replace('domain-', '')))
        );
      });

      const directStageMatch = agent.role === stage ? 35 : 0;
      const capOverlapScore = Math.min(20, matchedCaps.length * 8);
      const capabilityScore = Math.min(55, directStageMatch + capOverlapScore);
      const trustWeight = Number(((agent.trustScore / 100) * 30).toFixed(1));
      const experienceBonus = Math.min(15, agent.tasksCompleted * 1.5);
      const totalScore = Number((capabilityScore + trustWeight + experienceBonus).toFixed(1));

      const candidate: DiscoveryCandidate = {
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        stage,
        stageLabel: label,
        capabilityScore,
        trustWeight,
        experienceBonus,
        totalScore,
        matchedCapabilities: matchedCaps,
        selected: false,
      };
      scoredForStage.push({ agent, candidate });
    }

    scoredForStage.sort((a, b) => b.candidate.totalScore - a.candidate.totalScore);
    const pick = scoredForStage.find((item) => !chosenIds.has(item.agent.id));
    if (pick) {
      pick.candidate.selected = true;
      chosenIds.add(pick.agent.id);
      stageMap[stage] = pick.agent;
    }

    for (const item of scoredForStage) {
      if (!item.candidate.selected && chosenIds.has(item.agent.id)) {
        item.candidate.exclusionReason = 'Already assigned to an earlier stage';
      }
      candidates.push(item.candidate);
    }
  }

  if (!stageMap.research || !stageMap.analysis || !stageMap.report) {
    const missing: string[] = [];
    if (!stageMap.research) missing.push('research');
    if (!stageMap.analysis) missing.push('analysis');
    if (!stageMap.report) missing.push('report');
    throw new Error(`Discovery could not assemble 3 active eligible agents. Missing stages: ${missing.join(', ')}.`);
  }

  return {
    stages: {
      research: stageMap.research,
      analysis: stageMap.analysis,
      report: stageMap.report,
    },
    candidates,
  };
}

export interface FakeReviewAnalysis {
  flaggedReviewIds: string[];
  collusionScore: number;
  reasonsByReviewId: Record<string, string>;
  legitimateCount: number;
  fakeCount: number;
  reputationPenalty: number;
  shouldQuarantineReviewers: string[];
}

export function detectFakeReviews(
  reviews: ReviewRecord[],
  agentsById: Map<string, AgentProfile>,
  targetAgentId: string,
  windowMs = 10 * 60 * 1000,
): FakeReviewAnalysis {
  const target = agentsById.get(targetAgentId);
  const relevant = reviews.filter((r) => r.targetAgentId === targetAgentId);
  const flaggedSet = new Set<string>();
  const reasonsByReviewId: Record<string, string> = {};
  const quarantineSet = new Set<string>();

  // Group reviews by timestamp bursts
  const sortedByTime = [...relevant].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  // Track owner fingerprints across reviewers
  const reviewerFingerprintCount = new Map<string, number>();
  for (const r of relevant) {
    const reviewer = agentsById.get(r.reviewerAgentId);
    if (reviewer) {
      reviewerFingerprintCount.set(
        reviewer.ownerFingerprint,
        (reviewerFingerprintCount.get(reviewer.ownerFingerprint) ?? 0) + 1,
      );
    }
  }

  for (const r of relevant) {
    const reviewer = agentsById.get(r.reviewerAgentId);
    const reasons: string[] = [];

    if (!reviewer) {
      reasons.push('Reviewer identity not found in registry');
    } else {
      if (reviewer.isSybilAccount) {
        reasons.push('Account marked as Sybil / newly spawned cluster');
      }
      if (target && reviewer.ownerFingerprint === target.ownerFingerprint) {
        reasons.push('Shares exact owner fingerprint with target agent (self-review)');
      }
      if ((reviewerFingerprintCount.get(reviewer.ownerFingerprint) ?? 0) >= 2 && reviewer.tasksCompleted === 0) {
        reasons.push('Multiple zero-history accounts share the same owner fingerprint');
      }
      if (reviewer.tasksCompleted === 0 && !r.taskId) {
        reasons.push('No verified completed collaboration task backs this 5-star review');
      }
    }

    // Check tight temporal burst of positive reviews
    const rTime = new Date(r.createdAt).getTime();
    const nearbyPositive = sortedByTime.filter((other) => {
      const oTime = new Date(other.createdAt).getTime();
      return other.id !== r.id && other.rating >= 4 && Math.abs(oTime - rTime) <= windowMs;
    });
    if (nearbyPositive.length >= 2 && r.rating >= 4 && !r.taskId) {
      reasons.push(`Burst pattern: ${nearbyPositive.length + 1} unlinked positive reviews within 10 minutes`);
    }

    if (reasons.length > 0) {
      flaggedSet.add(r.id);
      reasonsByReviewId[r.id] = reasons.join('; ');
      if (reviewer && (reviewer.isSybilAccount || reviewer.tasksCompleted === 0)) {
        quarantineSet.add(reviewer.id);
      }
    }
  }

  const fakeCount = flaggedSet.size;
  const legitimateCount = relevant.length - fakeCount;
  const collusionScore =
    relevant.length === 0 ? 0 : Math.min(100, Math.round((fakeCount / relevant.length) * 100));
  const reputationPenalty = fakeCount >= 2 ? -Math.min(25, 10 + fakeCount * 3) : fakeCount === 1 ? -6 : 0;

  return {
    flaggedReviewIds: Array.from(flaggedSet),
    collusionScore,
    reasonsByReviewId,
    legitimateCount,
    fakeCount,
    reputationPenalty,
    shouldQuarantineReviewers: Array.from(quarantineSet),
  };
}

export interface WorkQualityEvaluation {
  score: number;
  verdict: 'Verified' | 'Needs Review' | 'Rejected';
  issues: string[];
  passedChecks: string[];
  reputationDelta: number;
  keywordCoverage: number;
  wordCount: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'using', 'create', 'write',
  'report', 'research', 'make', 'give', 'detailed', 'prepare', 'how', 'what', 'why', 'are', 'our',
]);

const PLACEHOLDER_PATTERNS = [
  /\blorem ipsum\b/i,
  /\btodo\b/i,
  /\[insert\b/i,
  /\btbd\b/i,
  /\bplaceholder\b/i,
  /\bfill in later\b/i,
  /\bdata unavailable\b/i,
];

export function evaluateWorkQuality(
  taskPrompt: string,
  submittedText: string,
  claimedComplete: boolean,
): WorkQualityEvaluation {
  const clean = submittedText.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const issues: string[] = [];
  const passedChecks: string[] = [];
  let score = 100;

  // 1. Word count rigor
  if (wordCount < 60) {
    score -= 40;
    issues.push(`Severely incomplete submission (${wordCount} words; minimum 60 required).`);
  } else if (wordCount < 110) {
    score -= 15;
    issues.push(`Thin coverage (${wordCount} words; target 110+ words for full synthesis).`);
  } else {
    passedChecks.push(`Substantive length (${wordCount} words)`);
  }

  // 2. Placeholder / lazy stub detection
  const matchedPlaceholders = PLACEHOLDER_PATTERNS.filter((re) => re.test(clean));
  if (matchedPlaceholders.length > 0) {
    score -= 30;
    issues.push('Contains unresolved placeholder markers (e.g., TODO, TBD, or lorem ipsum).');
  } else {
    passedChecks.push('No placeholder or stub markers detected');
  }

  // 3. Topic relevance / keyword coverage
  const promptTerms = Array.from(
    new Set(
      taskPrompt
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOPWORDS.has(w)),
    ),
  );
  const lowerOut = clean.toLowerCase();
  const coveredTerms = promptTerms.filter((t) => lowerOut.includes(t));
  const keywordCoverage =
    promptTerms.length === 0 ? 1 : Number((coveredTerms.length / promptTerms.length).toFixed(2));

  if (promptTerms.length > 0 && keywordCoverage < 0.4) {
    score -= 30;
    issues.push(`Low prompt relevance (${Math.round(keywordCoverage * 100)}% of key prompt terms addressed).`);
  } else {
    passedChecks.push(`Addresses ${Math.round(keywordCoverage * 100)}% of core prompt terms`);
  }

  // 4. Structural completeness
  const hasExecutive = /(summary|brief|overview|executive)/i.test(clean);
  const hasFindings = /(finding|insight|evidence|impact|result|metric)/i.test(clean);
  const hasRecommendation = /(recommend|next step|action|strategy|mitigation|conclusion)/i.test(clean);
  const sectionScore = [hasExecutive, hasFindings, hasRecommendation].filter(Boolean).length;

  if (sectionScore < 2) {
    score -= 22;
    issues.push(`Missing core report sections (${sectionScore}/3 structural markers present).`);
  } else {
    passedChecks.push(`Structured synthesis verified (${sectionScore}/3 core sections)`);
  }

  // 5. Repetitive filler check
  const uniqueRatio = wordCount > 0 ? new Set(words.map((w) => w.toLowerCase())).size / wordCount : 0;
  if (wordCount > 20 && uniqueRatio < 0.38) {
    score -= 20;
    issues.push('High lexical repetition detected (possible filler padding).');
  }

  const boundedScore = clampTrust(score);
  let verdict: 'Verified' | 'Needs Review' | 'Rejected';
  let reputationDelta = 0;

  if (boundedScore >= 72) {
    verdict = 'Verified';
    reputationDelta = boundedScore >= 88 ? 6 : 4;
  } else if (boundedScore >= 50) {
    verdict = 'Needs Review';
    reputationDelta = -6;
  } else {
    verdict = 'Rejected';
    reputationDelta = claimedComplete ? -18 : -10;
  }

  return {
    score: boundedScore,
    verdict,
    issues,
    passedChecks,
    reputationDelta,
    keywordCoverage,
    wordCount,
  };
}
