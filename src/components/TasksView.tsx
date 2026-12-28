import { useState, type FormEvent } from 'react';
import { Loader2, ArrowRight, CheckCircle2 } from 'lucide-react';
import type { AgentProfile, BrainProvider, HandoffMessage, NetworkTask } from '../shared/types';
import { DossierView } from './DossierView';

interface TasksViewProps {
  tasks: NetworkTask[];
  handoffs: HandoffMessage[];
  agents: AgentProfile[];
  networkHalted: boolean;
  geminiConfigured: boolean;
  groqConfigured: boolean;
  onRunTask: (payload: { prompt: string; title: string; brainMode: BrainProvider }) => Promise<string>;
}

const EXAMPLE_PROMPTS = [
  {
    title: 'AI Diagnostics in Rural Clinics',
    prompt: 'Create a detailed research report on AI diagnostic tools in rural healthcare clinics, analyzing accuracy risks, equity impacts, and governance recommendations.',
  },
  {
    title: 'Urban Microgrid Solar Economics',
    prompt: 'Research and analyze community solar microgrids for dense urban neighborhoods, comparing cost savings, reliability trade-offs, and policy incentives.',
  },
  {
    title: 'Securing Autonomous Agent Payments',
    prompt: 'Analyze security risks of autonomous AI agents handling institutional procurement workflows, identifying failure modes and human approval controls.',
  },
];

export function TasksView({
  tasks,
  handoffs,
  agents,
  networkHalted,
  geminiConfigured,
  groqConfigured,
  onRunTask,
}: TasksViewProps) {
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [brainMode, setBrainMode] = useState<BrainProvider>('auto');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(tasks[0]?.id ?? '');

  const activeTask = tasks.find((t) => t.id === selectedTaskId) ?? tasks[0] ?? null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (prompt.trim().length < 10) {
      setError('Describe the task in at least 10 characters so discovery can match capabilities.');
      return;
    }
    setRunning(true);
    try {
      const createdId = await onRunTask({
        title: title.trim(),
        prompt: prompt.trim(),
        brainMode,
      });
      setSelectedTaskId(createdId);
      setTitle('');
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Task failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Autonomous Discovery &amp; 3-Agent Teamwork</h2>
        <p className="text-sm text-slate-600 max-w-3xl">
          Submit a task below. AgentMesh automatically infers required capabilities, ranks active permitted agents by trust and fit, runs three distinct collaborators in sequence, verifies the final dossier, and updates trust scores.
        </p>
      </div>

      {/* Task Composer */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1">
            <label htmlFor="task-title" className="text-xs font-medium text-slate-700">Task Title (optional)</label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Climate Resilience Grid Brief"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="brain-mode" className="text-xs font-medium text-slate-700">Server AI Brain</label>
            <select
              id="brain-mode"
              value={brainMode}
              onChange={(e) => setBrainMode(e.target.value as BrainProvider)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
            >
              <option value="auto">Auto (Best Configured)</option>
              <option value="gemini" disabled={!geminiConfigured}>
                Gemini · gemini-helium {!geminiConfigured ? '(unset)' : ''}
              </option>
              <option value="groq" disabled={!groqConfigured}>
                Groq · gpt-oss {!groqConfigured ? '(unset)' : ''}
              </option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="task-prompt" className="text-xs font-medium text-slate-700">Task Instructions</label>
          <textarea
            id="task-prompt"
            rows={3}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the research report, comparative analysis, or strategic brief you want three AI agents to collaborate on..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#A94F2E]/30 focus:border-[#A94F2E]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Try sample:</span>
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex.title}
                type="button"
                onClick={() => {
                  setTitle(ex.title);
                  setPrompt(ex.prompt);
                  setError(null);
                }}
                className="text-[#A94F2E] hover:underline font-medium cursor-pointer"
              >
                {ex.title}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={running || networkHalted}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#A94F2E] hover:bg-[#8C3F23] disabled:opacity-55 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Collaborating (3 Agents)...</span>
              </>
            ) : (
              <>
                <span>Run Autonomous Teamwork</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

        {networkHalted && (
          <p className="text-xs text-amber-700 font-medium">
            The global Human Control kill-switch is active. Resume the network from the top bar or Controls view before submitting a task.
          </p>
        )}

        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}
      </form>

      {/* Task Selector Strip */}
      {tasks.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Submitted tasks">
            {tasks.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTask?.id === t.id}
                onClick={() => setSelectedTaskId(t.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap max-w-[260px] truncate cursor-pointer ${
                  activeTask?.id === t.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {t.title}
              </button>
            ))}
          </div>

          {activeTask && (
            <div className="space-y-6">
              {/* Transparent Auto-Discovery Scoring Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Autonomous Discovery Selection Log</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Formula: 55% Capability Match + 30% Verified Trust + 15% Task Experience (no human selection)
                    </p>
                  </div>
                  <div className="text-xs text-slate-600">
                    Inferred capabilities: <span className="font-mono">{activeTask.requiredCapabilities.join(', ')}</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-medium">Stage</th>
                        <th className="py-2 px-3 font-medium">Candidate</th>
                        <th className="py-2 px-3 font-medium text-right">Capability</th>
                        <th className="py-2 px-3 font-medium text-right">Trust Wt.</th>
                        <th className="py-2 px-3 font-medium text-right">Exp.</th>
                        <th className="py-2 px-3 font-medium text-right">Total</th>
                        <th className="py-2 pl-3 font-medium">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeTask.discoveryPlan.map((cand, idx) => (
                        <tr key={`${cand.stage}-${cand.agentId}-${idx}`} className={cand.selected ? 'bg-blue-50/40' : ''}>
                          <td className="py-2.5 pr-3 text-slate-600 whitespace-nowrap">{cand.stageLabel}</td>
                          <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{cand.agentName}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{cand.capabilityScore}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{cand.trustWeight}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{cand.experienceBonus}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">{cand.totalScore}</td>
                          <td className="py-2.5 pl-3">
                            {cand.selected ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#A94F2E]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Selected automatically
                              </span>
                            ) : (
                              <span className="text-slate-500">{cand.exclusionReason ?? 'Outranked by higher score'}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Unique Structured Dossier Output */}
              <DossierView key={activeTask.id} task={activeTask} handoffs={handoffs} agents={agents} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
