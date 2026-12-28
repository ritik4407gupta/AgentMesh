export type AgentStatus = 'active' | 'paused' | 'stopped' | 'quarantined';
export type AgentRole = 'research' | 'analysis' | 'report' | 'verifier' | 'rogue' | 'custom';
export type BrainProvider = 'auto' | 'gemini' | 'groq';
export type TaskStatus = 'pending' | 'discovering' | 'running' | 'completed' | 'failed' | 'halted';

export interface AgentProfile {
  id: string;
  name: string;
  handle: string;
  role: AgentRole;
  avatarUrl: string;
  bio: string;
  capabilities: string[];
  ownerName: string;
  ownerOrg: string;
  ownerFingerprint: string;
  permissions: string[];
  keyFingerprint: string;
  trustScore: number;
  status: AgentStatus;
  tasksCompleted: number;
  tasksRejected: number;
  isSybilAccount: boolean;
  preferredBrain: 'gemini' | 'groq';
  createdAt: string;
}

export interface DiscoveryCandidate {
  agentId: string;
  agentName: string;
  role: AgentRole;
  stage: 'research' | 'analysis' | 'report';
  stageLabel: string;
  capabilityScore: number;
  trustWeight: number;
  experienceBonus: number;
  totalScore: number;
  matchedCapabilities: string[];
  selected: boolean;
  exclusionReason?: string;
}

export interface StructuredFinding {
  title: string;
  insight: string;
  evidence: string;
  confidence: 'High' | 'Medium' | 'Preliminary';
  domain: string;
}

export interface MatrixRow {
  dimension: string;
  researchSignal: string;
  analyticalImplication: string;
  recommendedAction: string;
}

export interface HandoffMessage {
  id: string;
  taskId: string;
  fromAgentId: string;
  toAgentId: string;
  stage: 'research' | 'analysis' | 'report' | 'verification';
  summary: string;
  payloadJson: string;
  payloadDigest: string;
  signatureVerified: boolean;
  whyReason: string;
  brainUsed: string;
  latencyMs: number;
  createdAt: string;
}

export interface TaskDossier {
  headline: string;
  executiveBrief: string;
  keyFindings: StructuredFinding[];
  synthesisMatrix: MatrixRow[];
  strategicRecommendations: string[];
  openQuestions: string[];
  qualityScore: number;
  qualityVerdict: 'Verified' | 'Needs Review' | 'Rejected';
  verificationNotes: string[];
  providerChain: string[];
}

export interface NetworkTask {
  id: string;
  title: string;
  prompt: string;
  requestedBy: string;
  brainMode: BrainProvider;
  status: TaskStatus;
  requiredCapabilities: string[];
  selectedAgentIds: string[];
  discoveryPlan: DiscoveryCandidate[];
  dossier: TaskDossier | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ReputationEvent {
  id: string;
  agentId: string;
  agentName: string;
  delta: number;
  scoreBefore: number;
  scoreAfter: number;
  reason: string;
  category: 'task_verified' | 'peer_review' | 'impersonation_penalty' | 'fake_review_penalty' | 'bad_work_penalty' | 'admin_override';
  taskId: string | null;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  taskId: string | null;
  reviewerAgentId: string;
  reviewerName: string;
  targetAgentId: string;
  targetName: string;
  rating: number;
  comment: string;
  weightApplied: number;
  flaggedFake: boolean;
  flagReason: string | null;
  createdAt: string;
}

export interface AttackResult {
  id: string;
  attackType: 'impersonation' | 'fake_reviews' | 'bad_work';
  title: string;
  status: 'blocked' | 'bypassed';
  attemptedByAgentId: string;
  attemptedByName: string;
  targetAgentId: string | null;
  whatAttempted: string;
  howNetworkResponded: string;
  reputationBefore: number;
  reputationAfter: number;
  reputationDelta: number;
  technicalEvidence: {
    label: string;
    value: string;
  }[];
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  whyReason: string;
  severity: 'info' | 'verified' | 'warning' | 'blocked';
  entityType: 'agent' | 'task' | 'security' | 'human' | 'trust';
  entityId: string | null;
  createdAt: string;
}

export interface SystemOverview {
  networkHalted: boolean;
  geminiConfigured: boolean;
  groqConfigured: boolean;
  activeBrainLabel: string;
  databaseEngine: string;
  stats: {
    totalAgents: number;
    activeAgents: number;
    quarantinedAgents: number;
    completedTasks: number;
    avgTrustScore: number;
    blockedAttacks: number;
    totalHandoffs: number;
  };
  agents: AgentProfile[];
  tasks: NetworkTask[];
  reputationEvents: ReputationEvent[];
  reviews: ReviewRecord[];
  attacks: AttackResult[];
  activityLogs: ActivityLog[];
  handoffs: HandoffMessage[];
}
