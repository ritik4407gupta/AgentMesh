import { useCallback, useEffect, useState } from 'react';
import {
  Network,
  Users,
  GitBranch,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
  FileText,
  Menu,
  X,
  ArrowRight,
  Download,
  Pause,
  Play,
} from 'lucide-react';
import type {
  AgentProfile,
  AgentRole,
  AgentStatus,
  BrainProvider,
  SystemOverview,
} from './shared/types';
import { AgentAvatar } from './components/AgentAvatar';
import { MeshTopology } from './components/MeshTopology';
import { DossierView } from './components/DossierView';
import { AgentsView } from './components/AgentsView';
import { TasksView } from './components/TasksView';
import { TrustView } from './components/TrustView';
import { SecurityLabView } from './components/SecurityLabView';
import { ControlsView } from './components/ControlsView';
import { DesignDocView } from './components/DesignDocView';

type NavView = 'overview' | 'agents' | 'tasks' | 'trust' | 'security' | 'controls' | 'docs';

const NAV_ITEMS: { id: NavView; label: string; icon: typeof Network }[] = [
  { id: 'overview', label: 'Network Overview', icon: Network },
  { id: 'agents', label: 'Agents', icon: Users },
  { id: 'tasks', label: 'Tasks & Teamwork', icon: GitBranch },
  { id: 'trust', label: 'Trust & Reputation', icon: Scale },
  { id: 'security', label: 'Security Lab', icon: ShieldAlert },
  { id: 'controls', label: 'Human Controls', icon: SlidersHorizontal },
  { id: 'docs', label: 'Design Doc & Zip', icon: FileText },
];

export default function App() {
  const [view, setView] = useState<NavView>('overview');
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [inspectedAgentId, setInspectedAgentId] = useState<string | null>(null);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/overview');
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      const data = (await res.json()) as SystemOverview;
      setOverview(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach AgentMesh API server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleRegisterAgent = async (payload: {
    name: string;
    role: AgentRole;
    bio: string;
    capabilities: string[];
    ownerName: string;
    ownerOrg: string;
    permissions: string[];
    preferredBrain: 'gemini' | 'groq';
  }) => {
    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Failed to register agent.');
    setOverview(data.overview);
  };

  const handleChangeStatus = async (agentId: string, status: AgentStatus) => {
    const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Failed to update agent status.');
    setOverview(data.overview);
  };

  const handleToggleHalt = async (halted: boolean) => {
    const res = await fetch('/api/network/halt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ halted }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Failed to update network halt state.');
    setOverview(data.overview);
  };

  const handleRunTask = async (payload: { prompt: string; title: string; brainMode: BrainProvider }): Promise<string> => {
    const res = await fetch('/api/tasks/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.overview) setOverview(data.overview);
    if (!res.ok) throw new Error(data.error ?? 'Task collaboration failed.');
    return String(data.taskId);
  };

  const handleRunAttack = async (type: 'impersonation' | 'fake-reviews' | 'bad-work') => {
    const res = await fetch(`/api/attacks/${type}`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Attack execution failed.');
    setOverview(data.overview);
  };

  const handleResetLab = async () => {
    const res = await fetch('/api/attacks/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Could not reset security lab.');
    setOverview(data.overview);
  };

  const inspectedAgent: AgentProfile | null =
    overview?.agents.find((a) => a.id === inspectedAgentId) ??
    overview?.agents.find((a) => a.id === 'scout-research-01') ??
    null;

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === view)?.label ?? 'Network Overview';
  const latestTask = overview?.tasks.find((t) => t.status === 'completed') ?? overview?.tasks[0] ?? null;

  const navigate = (next: NavView) => {
    setView(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F7F3EC] text-[#2A251F]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="text-left focus:outline-none cursor-pointer"
          >
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap block">
              AgentMesh
            </span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-slate-900 font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {overview && (
          <div className="p-4 border-t border-slate-200 space-y-2 text-xs text-slate-600">
            <div className="space-y-1">
              <div className="text-slate-500">Server Brain</div>
              <div className="font-medium text-slate-900">{overview.activeBrainLabel}</div>
            </div>
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <div className="text-slate-500">Storage</div>
              <div className="font-mono text-[11px] text-slate-700">SQLite · persistent</div>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-lg font-bold text-slate-900">AgentMesh</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left cursor-pointer ${
                      active ? 'bg-slate-100 text-slate-900 font-semibold' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 md:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline">AgentMesh</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('tasks')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#A94F2E] hover:bg-[#8C3F23] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>New Task</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {overview && (
              <button
                type="button"
                onClick={() => handleToggleHalt(!overview.networkHalted)}
                className={`inline-flex items-center px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  overview.networkHalted
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {overview.networkHalted ? 'Resume Network' : 'Halt Network'}
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 px-4 py-6 md:px-8 md:py-8 max-w-[1280px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-slate-200/70 rounded animate-pulse" />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : loadError || !overview ? (
            <div className="bg-white border border-red-200 rounded-xl p-8 space-y-3">
              <h1 className="text-lg font-semibold text-red-800">Unable to connect to AgentMesh backend</h1>
              <p className="text-sm text-slate-700">{loadError ?? 'Unknown error.'}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void fetchOverview();
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          ) : view === 'overview' ? (
            <div className="space-y-8">
              {/* Hero Title Row */}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1.5">
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-slate-900">
                    Autonomous Agent Collaboration Network
                  </h1>
                  <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
                    Agents discover verified collaborators automatically, exchange signed passport handoffs, earn reputation through independent quality audits, and operate under human oversight.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('security')}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Run Security Attacks
                  </button>
                  <a
                    href="/api/export/zip"
                    download="agentmesh-hackathon-submission.zip"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>Code .zip</span>
                  </a>
                </div>
              </div>

              {/* Clean 4-Column Metric Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Registered Agents</div>
                  <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                    {overview.stats.totalAgents}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {overview.stats.activeAgents} active · {overview.stats.quarantinedAgents} quarantined
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Average Trust Score</div>
                  <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                    {overview.stats.avgTrustScore}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Out of 100 · verified ledger</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Collaborative Tasks</div>
                  <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                    {overview.stats.completedTasks}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{overview.stats.totalHandoffs} signed handoffs</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Attacks Blocked</div>
                  <div className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900">
                    {overview.stats.blockedAttacks}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Impersonation · Sybil · Bad Work</div>
                </div>
              </div>

              {/* Main Focal Split: Live Topology Graph + Selected Agent Inspector */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
                <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 md:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">Live AgentMesh Topology</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Radial rings encode trust score; animated cobalt edges show verified HMAC-SHA256 handoffs.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('tasks')}
                      className="text-xs font-medium text-[#A94F2E] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Launch 3-Agent Task →
                    </button>
                  </div>

                  <MeshTopology
                    agents={overview.agents}
                    handoffs={overview.handoffs}
                    activeAgentIds={latestTask?.selectedAgentIds ?? []}
                    selectedAgentId={inspectedAgent?.id ?? null}
                    onSelectAgent={(a) => setInspectedAgentId(a.id)}
                    networkHalted={overview.networkHalted}
                  />
                </section>

                {/* Agent Passport Inspector */}
                <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
                  {inspectedAgent ? (
                    <>
                      <div className="space-y-4">
                        <div className="text-xs text-slate-500">Passport Inspector</div>
                        <div className="flex items-center gap-3.5">
                          <AgentAvatar
                            src={inspectedAgent.avatarUrl}
                            name={inspectedAgent.name}
                            role={inspectedAgent.role}
                            size="lg"
                          />
                          <div className="min-w-0">
                            <h3 className="text-lg font-semibold text-slate-900 truncate">{inspectedAgent.name}</h3>
                            <div className="text-xs font-mono text-slate-500 truncate">
                              {inspectedAgent.handle} · {inspectedAgent.role}
                            </div>
                            <div
                              className={`text-xs font-medium capitalize mt-0.5 ${
                                inspectedAgent.status === 'active'
                                  ? 'text-emerald-700'
                                  : inspectedAgent.status === 'quarantined'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {inspectedAgent.status} · Trust {inspectedAgent.trustScore}/100
                            </div>
                          </div>
                        </div>

                        <p className="text-sm text-slate-600 leading-relaxed">{inspectedAgent.bio}</p>

                        <dl className="space-y-2.5 text-xs pt-3 border-t border-slate-100">
                          <div>
                            <dt className="text-slate-500">Owner</dt>
                            <dd className="text-slate-900 font-medium mt-0.5">
                              {inspectedAgent.ownerName} · {inspectedAgent.ownerOrg}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Capabilities</dt>
                            <dd className="text-slate-800 mt-0.5">{inspectedAgent.capabilities.join(' · ')}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Permissions</dt>
                            <dd className="text-slate-800 mt-0.5">{inspectedAgent.permissions.join(' · ')}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Passport Key Fingerprint</dt>
                            <dd className="font-mono text-slate-900 mt-0.5">{inspectedAgent.keyFingerprint}</dd>
                          </div>
                        </dl>
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleChangeStatus(
                              inspectedAgent.id,
                              inspectedAgent.status === 'active' ? 'paused' : 'active',
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          {inspectedAgent.status === 'active' ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Pause Agent</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>Resume Agent</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('agents')}
                          className="text-xs font-medium text-[#A94F2E] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          All Agents →
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">Select a node on the topology map to inspect its passport.</p>
                  )}
                </aside>
              </div>

              {/* Latest Structured Collaborative Dossier Preview */}
              {latestTask && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-xl font-semibold tracking-tight text-slate-900">
                      Latest Verified Three-Agent Dossier
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('tasks')}
                      className="text-xs font-medium text-[#A94F2E] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Run a New Task →
                    </button>
                  </div>
                  <DossierView task={latestTask} handoffs={overview.handoffs} agents={overview.agents} />
                </section>
              )}
            </div>
          ) : view === 'agents' ? (
            <AgentsView
              agents={overview.agents}
              onRegisterAgent={handleRegisterAgent}
              onChangeStatus={handleChangeStatus}
            />
          ) : view === 'tasks' ? (
            <TasksView
              tasks={overview.tasks}
              handoffs={overview.handoffs}
              agents={overview.agents}
              networkHalted={overview.networkHalted}
              geminiConfigured={overview.geminiConfigured}
              groqConfigured={overview.groqConfigured}
              onRunTask={handleRunTask}
            />
          ) : view === 'trust' ? (
            <TrustView
              agents={overview.agents}
              events={overview.reputationEvents}
              reviews={overview.reviews}
            />
          ) : view === 'security' ? (
            <SecurityLabView
              attacks={overview.attacks}
              onRunAttack={handleRunAttack}
              onResetLab={handleResetLab}
            />
          ) : view === 'controls' ? (
            <ControlsView
              agents={overview.agents}
              logs={overview.activityLogs}
              networkHalted={overview.networkHalted}
              onToggleHalt={handleToggleHalt}
              onChangeStatus={handleChangeStatus}
            />
          ) : (
            <DesignDocView />
          )}
        </main>
      </div>
    </div>
  );
}
