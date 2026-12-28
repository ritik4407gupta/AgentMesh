import { Power, Pause, Play, Square } from 'lucide-react';
import type { ActivityLog, AgentProfile, AgentStatus } from '../shared/types';
import { AgentAvatar } from './AgentAvatar';

interface ControlsViewProps {
  agents: AgentProfile[];
  logs: ActivityLog[];
  networkHalted: boolean;
  onToggleHalt: (halted: boolean) => Promise<void>;
  onChangeStatus: (agentId: string, status: AgentStatus) => Promise<void>;
}

export function ControlsView({
  agents,
  logs,
  networkHalted,
  onToggleHalt,
  onChangeStatus,
}: ControlsViewProps) {
  const controllable = agents.filter((a) => !a.isSybilAccount);

  const severityTone = (sev: ActivityLog['severity']) => {
    if (sev === 'blocked') return 'text-red-700';
    if (sev === 'warning') return 'text-amber-700';
    if (sev === 'verified') return 'text-emerald-700';
    return 'text-slate-600';
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Human Control &amp; Decision Audit</h2>
        <p className="text-sm text-slate-600 max-w-3xl">
          Humans maintain full authority over AgentMesh: see what every agent did, read the plain-English justification for why it acted, pause or stop individual agents, or halt the entire network immediately.
        </p>
      </div>

      {/* Global Kill-Switch */}
      <section
        className={`border rounded-xl p-6 flex flex-wrap items-center justify-between gap-4 ${
          networkHalted ? 'bg-red-50 border-red-200' : 'bg-white border-slate-200'
        }`}
      >
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-slate-900">
            Global Network Kill-Switch · {networkHalted ? 'HALTED' : 'Operational'}
          </h3>
          <p className="text-sm text-slate-600">
            {networkHalted
              ? 'All new autonomous discovery and task execution are blocked until an operator lifts the halt.'
              : 'Immediately stops autonomous discovery and blocks any new multi-agent task runs.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleHalt(!networkHalted)}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            networkHalted
              ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
              : 'bg-red-700 hover:bg-red-800 text-white'
          }`}
        >
          <Power className="w-4 h-4" />
          <span>{networkHalted ? 'Resume Network' : 'Emergency Halt'}</span>
        </button>
      </section>

      {/* Per-Agent Stop Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Individual Agent Controls</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-4 font-medium">Agent</th>
                <th className="py-2 px-4 font-medium">Owner</th>
                <th className="py-2 px-4 font-medium">Status</th>
                <th className="py-2 px-4 font-medium text-right">Trust</th>
                <th className="py-2 pl-4 font-medium text-right">Control Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {controllable.map((agent) => (
                <tr key={agent.id}>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-3">
                      <AgentAvatar src={agent.avatarUrl} name={agent.name} role={agent.role} size="sm" />
                      <div>
                        <div className="font-medium text-slate-900">{agent.name}</div>
                        <div className="text-xs text-slate-500 font-mono">{agent.role} · {agent.keyFingerprint}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{agent.ownerName}</td>
                  <td className="py-3 px-4 text-xs font-medium capitalize whitespace-nowrap">
                    <span
                      className={
                        agent.status === 'active'
                          ? 'text-emerald-700'
                          : agent.status === 'quarantined'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }
                    >
                      {agent.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900">{agent.trustScore}</td>
                  <td className="py-3 pl-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeStatus(agent.id, 'active')}
                        disabled={agent.status === 'active'}
                        aria-label={`Resume ${agent.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 rounded-md cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Resume</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeStatus(agent.id, 'paused')}
                        disabled={agent.status === 'paused'}
                        aria-label={`Pause ${agent.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 rounded-md cursor-pointer"
                      >
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeStatus(agent.id, 'stopped')}
                        disabled={agent.status === 'stopped'}
                        aria-label={`Stop ${agent.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 rounded-md cursor-pointer"
                      >
                        <Square className="w-3 h-3" />
                        <span>Stop</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Explainability Audit Log */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Activity &amp; Reasoning Log</h3>
          <p className="text-xs text-slate-500 mt-0.5">Every entry records both what occurred and why the agent or system took that action.</p>
        </div>

        <div className="divide-y divide-slate-100">
          {logs.map((log) => (
            <div key={log.id} className="py-3 grid grid-cols-1 md:grid-cols-12 gap-2 text-xs items-baseline">
              <div className="md:col-span-2 font-mono tabular-nums text-slate-500">
                {new Date(log.createdAt).toLocaleTimeString()}
              </div>
              <div className="md:col-span-2 font-medium text-slate-900">{log.actorName}</div>
              <div className="md:col-span-8 space-y-0.5">
                <div className={`font-medium ${severityTone(log.severity)}`}>{log.action}</div>
                <div className="text-slate-600">Why: {log.whyReason}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
