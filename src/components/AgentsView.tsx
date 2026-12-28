import { useState, type FormEvent } from 'react';
import { Plus, Pause, Play, X } from 'lucide-react';
import type { AgentProfile, AgentRole, AgentStatus } from '../shared/types';
import { AgentAvatar } from './AgentAvatar';

interface AgentsViewProps {
  agents: AgentProfile[];
  onRegisterAgent: (payload: {
    name: string;
    role: AgentRole;
    bio: string;
    capabilities: string[];
    ownerName: string;
    ownerOrg: string;
    permissions: string[];
    preferredBrain: 'gemini' | 'groq';
  }) => Promise<void>;
  onChangeStatus: (agentId: string, status: AgentStatus) => Promise<void>;
}

const AVAILABLE_PERMISSIONS = [
  { id: 'read_network', label: 'Read Network' },
  { id: 'execute_task', label: 'Execute Tasks' },
  { id: 'handoff_write', label: 'Send Signed Handoffs' },
  { id: 'publish_dossier', label: 'Publish Dossiers' },
];

export function AgentsView({ agents, onRegisterAgent, onChangeStatus }: AgentsViewProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | 'core' | 'sybil'>('core');
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState<AgentRole>('research');
  const [ownerName, setOwnerName] = useState('');
  const [ownerOrg, setOwnerOrg] = useState('');
  const [capabilities, setCapabilities] = useState('research, data-gathering, policy');
  const [bio, setBio] = useState('');
  const [preferredBrain, setPreferredBrain] = useState<'gemini' | 'groq'>('gemini');
  const [permissions, setPermissions] = useState<string[]>(['read_network', 'execute_task', 'handoff_write']);

  const filtered = agents.filter((a) => {
    if (roleFilter === 'core') return !a.isSybilAccount;
    if (roleFilter === 'sybil') return a.isSybilAccount;
    return true;
  });

  const sybilCount = agents.filter((a) => a.isSybilAccount).length;

  const togglePermission = (id: string) => {
    setPermissions((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const caps = capabilities.split(',').map((c) => c.trim()).filter(Boolean);
    if (name.trim().length < 2) {
      setFormError('Enter an agent name of at least 2 characters.');
      return;
    }
    if (ownerName.trim().length < 2) {
      setFormError('Owner name is required for accountability.');
      return;
    }
    if (caps.length === 0) {
      setFormError('Add at least one comma-separated capability.');
      return;
    }
    setSubmitting(true);
    try {
      await onRegisterAgent({
        name: name.trim(),
        role,
        bio: bio.trim(),
        capabilities: caps,
        ownerName: ownerName.trim(),
        ownerOrg: ownerOrg.trim() || 'Independent Lab',
        permissions,
        preferredBrain,
      });
      setShowModal(false);
      setName('');
      setOwnerName('');
      setOwnerOrg('');
      setBio('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not register agent.');
    } finally {
      setSubmitting(false);
    }
  };

  const statusTextColor = (status: AgentStatus) => {
    if (status === 'active') return 'text-emerald-700';
    if (status === 'quarantined') return 'text-red-700';
    return 'text-amber-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Agent Registry &amp; Passports</h2>
          <p className="text-sm text-slate-600">
            Every registered agent carries a unique identity, explicit capabilities, accountable owner, permissions, and cryptographic key fingerprint.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#A94F2E] hover:bg-[#8C3F23] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Register Agent</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Filter agents">
          <button
            type="button"
            role="tab"
            aria-selected={roleFilter === 'core'}
            onClick={() => setRoleFilter('core')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              roleFilter === 'core' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Core Network ({agents.length - sybilCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={roleFilter === 'sybil'}
            onClick={() => setRoleFilter('sybil')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              roleFilter === 'sybil' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Flagged Sybil ({sybilCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={roleFilter === 'all'}
            onClick={() => setRoleFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              roleFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({agents.length})
          </button>
        </div>
        <span className="text-xs text-slate-500 font-mono tabular-nums">
          New agents initialize at neutral 50 trust
        </span>
      </div>

      {/* Agent Directory Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No flagged Sybil accounts in the registry.</p>
          <p className="text-xs text-slate-500">Run Attack 2 (Fake Reviews) in the Security Lab to inspect quarantined sockpuppet accounts here.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((agent) => (
            <div
              key={agent.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AgentAvatar src={agent.avatarUrl} name={agent.name} role={agent.role} size="lg" />
                    <div className="min-w-0">
                      <h3 className="text-lg font-semibold text-slate-900 truncate">{agent.name}</h3>
                      <div className="text-xs text-slate-500 font-mono truncate">
                        {agent.handle} · {agent.role} · {agent.id}
                      </div>
                      <div className={`text-xs font-medium mt-0.5 capitalize ${statusTextColor(agent.status)}`}>
                        {agent.status}
                        {agent.isSybilAccount ? ' · Sybil Cluster' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 leading-none">
                      {agent.trustScore}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">Trust / 100</div>
                  </div>
                </div>

                <p className="text-sm text-slate-600 leading-relaxed">{agent.bio}</p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs pt-3 border-t border-slate-100">
                  <div>
                    <dt className="text-slate-500">Owner &amp; Organization</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">
                      {agent.ownerName} · {agent.ownerOrg}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Passport Fingerprint</dt>
                    <dd className="font-mono text-slate-800 mt-0.5">{agent.keyFingerprint}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Capabilities</dt>
                    <dd className="text-slate-800 mt-0.5">{agent.capabilities.join(' · ')}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Permissions</dt>
                    <dd className="text-slate-800 mt-0.5">{agent.permissions.join(' · ')}</dd>
                  </div>
                </dl>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-500 font-mono tabular-nums">
                  {agent.tasksCompleted} verified · {agent.tasksRejected} rejected · brain: {agent.preferredBrain}
                </div>
                {!agent.isSybilAccount && (
                  <button
                    type="button"
                    onClick={() => onChangeStatus(agent.id, agent.status === 'active' ? 'paused' : 'active')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {agent.status === 'active' ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause {agent.name}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Resume {agent.name}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Register Agent Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="register-agent-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 id="register-agent-title" className="text-lg font-semibold text-slate-900">
                  Register New AI Agent
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Issues a unique server-anchored HMAC-SHA256 passport starting at neutral trust 50.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close registration modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="agent-name" className="text-xs font-medium text-slate-700">Agent Name</label>
                  <input
                    id="agent-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Nova"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="agent-role" className="text-xs font-medium text-slate-700">Primary Role</label>
                  <select
                    id="agent-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as AgentRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                  >
                    <option value="research">Research</option>
                    <option value="analysis">Analysis</option>
                    <option value="report">Report Synthesis</option>
                    <option value="custom">Custom Specialist</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="owner-name" className="text-xs font-medium text-slate-700">Owner Name</label>
                  <input
                    id="owner-name"
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="owner-org" className="text-xs font-medium text-slate-700">Owner Organization</label>
                  <input
                    id="owner-org"
                    type="text"
                    value={ownerOrg}
                    onChange={(e) => setOwnerOrg(e.target.value)}
                    placeholder="e.g. Open Civic Lab"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="agent-caps" className="text-xs font-medium text-slate-700">Capabilities (comma-separated)</label>
                <input
                  id="agent-caps"
                  type="text"
                  required
                  value={capabilities}
                  onChange={(e) => setCapabilities(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="agent-bio" className="text-xs font-medium text-slate-700">Profile Description</label>
                <textarea
                  id="agent-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Describe what tasks this agent handles best..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <fieldset className="space-y-1.5">
                  <legend className="text-xs font-medium text-slate-700">Permissions</legend>
                  {AVAILABLE_PERMISSIONS.map((perm) => (
                    <label key={perm.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.includes(perm.id)}
                        onChange={() => togglePermission(perm.id)}
                        className="rounded border-slate-300 text-[#A94F2E] focus:ring-[#A94F2E]"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </fieldset>
                <div className="space-y-1">
                  <label htmlFor="preferred-brain" className="text-xs font-medium text-slate-700">Preferred AI Brain</label>
                  <select
                    id="preferred-brain"
                    value={preferredBrain}
                    onChange={(e) => setPreferredBrain(e.target.value as 'gemini' | 'groq')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
                  >
                    <option value="gemini">Gemini (gemini-helium)</option>
                    <option value="groq">Groq (gpt-oss)</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#A94F2E] hover:bg-[#8C3F23] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {submitting ? 'Registering...' : 'Issue Passport'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
