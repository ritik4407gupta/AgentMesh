import { useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { AgentProfile, HandoffMessage, NetworkTask } from '../shared/types';
import { AgentAvatar } from './AgentAvatar';

interface DossierViewProps {
  task: NetworkTask;
  handoffs: HandoffMessage[];
  agents: AgentProfile[];
}

export function DossierView({ task, handoffs, agents }: DossierViewProps) {
  const [open, setOpen] = useState<number | null>(null);
  const agentsById = new Map(agents.map((a) => [a.id, a]));
  const taskHandoffs = handoffs
    .filter((h) => h.taskId === task.id)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  if (task.status === 'failed') {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 space-y-2">
        <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
          <XCircle className="w-4 h-4" />
          <span>Task execution failed</span>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">{task.errorMessage ?? 'Upstream AI provider error.'}</p>
        <p className="text-xs text-slate-500">
          AgentMesh never substitutes fake outputs when Gemini or Groq encounters an error. Confirm your API key in Settings &gt; Secrets and retry.
        </p>
      </div>
    );
  }

  if (!task.dossier) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
        No finalized dossier is attached to this task yet.
      </div>
    );
  }

  const d = task.dossier;
  const verdictTone =
    d.qualityVerdict === 'Verified'
      ? 'text-emerald-700'
      : d.qualityVerdict === 'Rejected'
      ? 'text-red-700'
      : 'text-amber-700';

  const VerdictIcon =
    d.qualityVerdict === 'Verified'
      ? CheckCircle2
      : d.qualityVerdict === 'Rejected'
      ? XCircle
      : AlertTriangle;

  const picked = open === null ? undefined : d.keyFindings[open];
  const h = 'font-display text-lg text-slate-900';

  return (
    <article key={task.id} className="border-t-2 border-slate-900 pt-5 space-y-7" data-testid="dossier-view">
      <header className="space-y-3">
        <p className="text-sm text-slate-600">{task.prompt}</p>
        <h3 className="font-display text-2xl md:text-3xl leading-snug text-slate-900 max-w-[34ch]">{d.headline}</h3>
        <p className="text-base leading-relaxed text-slate-700 max-w-[68ch]">{d.executiveBrief}</p>
        <p className={`flex items-center gap-1.5 text-sm font-semibold ${verdictTone}`}>
          <VerdictIcon className="w-4 h-4" />
          {d.qualityVerdict}, quality {d.qualityScore} out of 100
        </p>
      </header>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-x-5">
        {d.keyFindings.map((f, i) => (
          <button key={i} type="button" aria-pressed={open === i} onClick={() => setOpen(open === i ? null : i)}
            className={`flex flex-col gap-1 text-left border-t px-1 pt-3 pb-5 cursor-pointer hover:bg-white ${open === i ? 'bg-white border-t-[3px] border-blue-600' : 'border-slate-200'}`}>
            <span className="font-display text-3xl text-blue-600">{f.confidence}</span>
            <span className="text-xs text-slate-500">confidence, {f.domain}</span>
            <strong className="text-sm text-slate-900">{f.title}</strong>
            <span className="text-sm text-slate-700">{f.insight}</span>
          </button>
        ))}
      </div>

      <div className="bg-slate-100 rounded-2xl px-4 py-3 text-sm" aria-live="polite">
        <h4 className="font-semibold mb-1">{picked ? 'Where that comes from' : 'Select a finding to see its evidence'}</h4>
        {picked && <p className="text-slate-700">{picked.evidence}</p>}
      </div>

      <section>
        <h4 className={h}>What to do</h4>
        <ol className="list-decimal pl-5 mt-2 space-y-2 text-slate-700">
          {d.strategicRecommendations.map((r, i) => <li key={i}>{r}</li>)}
        </ol>
      </section>

      {d.openQuestions.length > 0 && (
        <section>
          <h4 className={h}>What is still open</h4>
          <ul className="list-disc pl-5 mt-2 space-y-1 text-slate-600">
            {d.openQuestions.map((q, i) => <li key={i}>{q}</li>)}
          </ul>
        </section>
      )}

      <section>
        <h4 className={h}>Who made this</h4>
        <div className="mt-3 grid gap-3">
          {task.selectedAgentIds.map((id) => {
            const agent = agentsById.get(id);
            return agent && (
              <div key={id} className="flex items-center gap-3 text-sm">
                <AgentAvatar src={agent.avatarUrl} name={agent.name} role={agent.role} size="sm" />
                <p><strong>{agent.name}</strong> did the {agent.role}</p>
              </div>
            );
          })}
        </div>
      </section>

      <details className="border-t border-slate-200 pt-3 text-sm">
        <summary className="cursor-pointer text-slate-600">Compare what each agent found</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-left mt-2">
            <thead><tr className="text-slate-500">{['Dimension', 'Research signal', 'What it means', 'What to do'].map((x) => <th key={x} className="py-2 pr-4 font-medium">{x}</th>)}</tr></thead>
            <tbody>
              {d.synthesisMatrix.map((r, i) => (
                <tr key={i} className="align-top border-t border-slate-200">
                  {[r.dimension, r.researchSignal, r.analyticalImplication, r.recommendedAction].map((x, j) => <td key={j} className="py-2 pr-4">{x}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <details className="border-t border-slate-200 pt-3 text-sm">
        <summary className="cursor-pointer text-slate-600">Why you can trust this: signed handoffs and audit notes</summary>
        <p className="mt-2 text-xs text-slate-500">Task {task.id}, {new Date(task.completedAt ?? task.createdAt).toLocaleString()}, {d.providerChain.join(' / ')}</p>
        {taskHandoffs.map((x) => (
          <div key={x.id} className="border-t border-slate-200 py-2 mt-2">
            <p><strong>{agentsById.get(x.fromAgentId)?.name ?? x.fromAgentId}</strong> to <strong>{agentsById.get(x.toAgentId)?.name ?? x.toAgentId}</strong>, {x.stage}</p>
            <p className="text-slate-700">{x.summary}</p>
            <p className="font-mono text-xs text-slate-500">{x.signatureVerified ? 'HMAC verified' : 'Unverified'}, {x.payloadDigest.slice(0, 8)}, {x.latencyMs}ms</p>
          </div>
        ))}
        <ul className="list-disc pl-5 mt-2 text-slate-600">{d.verificationNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
      </details>
    </article>
  );
}
