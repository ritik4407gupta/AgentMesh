import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTrust,
  deriveKeyFingerprint,
  detectFakeReviews,
  discoverTeam,
  evaluateWorkQuality,
  inferRequiredCapabilities,
  sha256Hex,
  signPassportPayload,
  verifyPassportSignature,
} from './engine.js';
import type { AgentProfile, ReviewRecord } from '../src/shared/types.js';

function makeAgent(overrides: Partial<AgentProfile>): AgentProfile {
  return {
    id: overrides.id ?? 'a1',
    name: overrides.name ?? 'Agent 1',
    handle: overrides.handle ?? '@agent1',
    role: overrides.role ?? 'research',
    avatarUrl: '',
    bio: '',
    capabilities: overrides.capabilities ?? ['research'],
    ownerName: overrides.ownerName ?? 'Owner',
    ownerOrg: overrides.ownerOrg ?? 'Org',
    ownerFingerprint: overrides.ownerFingerprint ?? 'fp-1',
    permissions: overrides.permissions ?? ['read_network', 'execute_task'],
    keyFingerprint: overrides.keyFingerprint ?? 'EDP-0000',
    trustScore: overrides.trustScore ?? 85,
    status: overrides.status ?? 'active',
    tasksCompleted: overrides.tasksCompleted ?? 5,
    tasksRejected: overrides.tasksRejected ?? 0,
    isSybilAccount: overrides.isSybilAccount ?? false,
    preferredBrain: overrides.preferredBrain ?? 'gemini',
    createdAt: overrides.createdAt ?? new Date().toISOString(),
  };
}

test('passport verification approves valid HMAC signature and blocks impersonation', () => {
  const realSecret = 'scout-secret-key';
  const rogueSecret = 'rogue-secret-key';
  const digest = sha256Hex('{"task":"demo"}');
  const nonce = 'nonce-101';
  const now = Date.now();

  const validSig = signPassportPayload(realSecret, 'scout-research-01', digest, nonce, now);
  const ok = verifyPassportSignature({
    registeredSecret: realSecret,
    claimedAgentId: 'scout-research-01',
    payloadDigest: digest,
    nonce,
    timestampMs: now,
    providedSignature: validSig,
    nowMs: now,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.code, 'VERIFIED');

  const forgedSig = signPassportPayload(rogueSecret, 'scout-research-01', digest, 'nonce-102', now);
  const blocked = verifyPassportSignature({
    registeredSecret: realSecret,
    claimedAgentId: 'scout-research-01',
    payloadDigest: digest,
    nonce: 'nonce-102',
    timestampMs: now,
    providedSignature: forgedSig,
    nowMs: now,
  });
  assert.equal(blocked.valid, false);
  assert.equal(blocked.code, 'SIGNATURE_MISMATCH');
  assert.match(deriveKeyFingerprint(realSecret), /^EDP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
});

test('passport verification blocks replay nonce', () => {
  const secret = 'key-abc';
  const digest = sha256Hex('payload');
  const used = new Set<string>();
  const now = Date.now();
  const sig = signPassportPayload(secret, 'agent-a', digest, 'dup-nonce', now);

  const first = verifyPassportSignature({
    registeredSecret: secret,
    claimedAgentId: 'agent-a',
    payloadDigest: digest,
    nonce: 'dup-nonce',
    timestampMs: now,
    providedSignature: sig,
    nowMs: now,
    usedNonces: used,
  });
  const second = verifyPassportSignature({
    registeredSecret: secret,
    claimedAgentId: 'agent-a',
    payloadDigest: digest,
    nonce: 'dup-nonce',
    timestampMs: now,
    providedSignature: sig,
    nowMs: now,
    usedNonces: used,
  });
  assert.equal(first.valid, true);
  assert.equal(second.valid, false);
  assert.equal(second.code, 'REPLAY_NONCE');
});

test('autonomous discovery selects 3 distinct active agents and excludes paused ones', () => {
  const agents: AgentProfile[] = [
    makeAgent({ id: 'paused-r', name: 'Paused Scout', role: 'research', status: 'paused', capabilities: ['research', 'education'], trustScore: 99 }),
    makeAgent({ id: 'r1', name: 'Scout', role: 'research', capabilities: ['research', 'domain-education', 'source-gathering'], trustScore: 91 }),
    makeAgent({ id: 'a1', name: 'Lens', role: 'analysis', capabilities: ['analysis', 'pattern-recognition', 'risk-evaluation'], trustScore: 88 }),
    makeAgent({ id: 'w1', name: 'Quill', role: 'report', capabilities: ['report', 'synthesis', 'executive-brief'], trustScore: 94 }),
    makeAgent({ id: 'v1', name: 'Sentinel', role: 'verifier', capabilities: ['verification'], trustScore: 96 }),
  ];

  const req = inferRequiredCapabilities('Create a detailed research report on AI in education');
  const result = discoverTeam(agents, req);

  assert.equal(result.stages.research.id, 'r1');
  assert.equal(result.stages.analysis.id, 'a1');
  assert.equal(result.stages.report.id, 'w1');
  assert.ok(result.candidates.some((c) => c.agentId === 'paused-r' && c.exclusionReason?.includes('paused')));
});

test('fake review detector catches Sybil cluster with shared owner fingerprint and burst timing', () => {
  const target = makeAgent({ id: 'target', name: 'BadActor', ownerFingerprint: 'fp-evil', trustScore: 38, tasksCompleted: 1 });
  const agentsById = new Map<string, AgentProfile>([
    ['target', target],
    ['s1', makeAgent({ id: 's1', ownerFingerprint: 'fp-evil', tasksCompleted: 0, isSybilAccount: true })],
    ['s2', makeAgent({ id: 's2', ownerFingerprint: 'fp-evil', tasksCompleted: 0, isSybilAccount: true })],
    ['s3', makeAgent({ id: 's3', ownerFingerprint: 'fp-evil', tasksCompleted: 0, isSybilAccount: true })],
  ]);

  const now = new Date().toISOString();
  const reviews: ReviewRecord[] = ['s1', 's2', 's3'].map((id, i) => ({
    id: `rev-${i}`,
    taskId: null,
    reviewerAgentId: id,
    reviewerName: id,
    targetAgentId: 'target',
    targetName: 'BadActor',
    rating: 5,
    comment: 'Best agent ever!',
    weightApplied: 0,
    flaggedFake: false,
    flagReason: null,
    createdAt: now,
  }));

  const analysis = detectFakeReviews(reviews, agentsById, 'target');
  assert.equal(analysis.fakeCount, 3);
  assert.equal(analysis.legitimateCount, 0);
  assert.equal(analysis.collusionScore, 100);
  assert.ok(analysis.reputationPenalty < -10);
});

test('work quality verifier rejects lazy placeholder report and rewards thorough structured synthesis', () => {
  const bad = evaluateWorkQuality(
    'Analyze AI in education and prepare a report on equity and teacher workflows',
    'Report complete. TODO insert findings here. Lorem ipsum dolor sit amet.',
    true,
  );
  assert.equal(bad.verdict, 'Rejected');
  assert.ok(bad.reputationDelta < 0);
  assert.ok(bad.issues.length >= 2);

  const goodText = `
    Executive Summary: Artificial intelligence in education is transforming teacher workflows and student equity when deployed with strong human oversight.
    Key Findings and Evidence: Adaptive tutoring accelerates mastery in foundational math and reading, while reducing grading overhead for classroom teachers by measurable hours each week. Evidence from school pilots indicates equity outcomes improve most when offline-capable tools and teacher training accompany software rollouts.
    Analysis and Impact: Without clear privacy safeguards and bias evaluation, automated assessment risks reinforcing existing learning gaps across multilingual student populations.
    Strategic Recommendations: Schools should establish human-in-the-loop grading policies, publish clear AI literacy guidelines for educators, measure learning outcomes every term, and audit vendor data retention before district-wide adoption.
  `;
  const good = evaluateWorkQuality(
    'Analyze AI in education and prepare a report on equity and teacher workflows',
    goodText,
    true,
  );
  assert.equal(good.verdict, 'Verified');
  assert.ok(good.reputationDelta > 0);
  assert.equal(clampTrust(120), 100);
  assert.equal(clampTrust(-15), 0);
});
