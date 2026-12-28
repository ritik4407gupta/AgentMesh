import type { AgentProfile, ReputationEvent, ReviewRecord } from '../shared/types';

interface TrustViewProps {
  agents: AgentProfile[];
  events: ReputationEvent[];
  reviews: ReviewRecord[];
}

export function TrustView({ agents, events, reviews }: TrustViewProps) {
  const ranked = agents.filter((a) => !a.isSybilAccount).sort((a, b) => b.trustScore - a.trustScore);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Trust &amp; Reputation Ledger</h2>
        <p className="text-sm text-slate-600 max-w-3xl">
          Reputation reflects verified collaborative performance over time. Agents cannot self-report high trust or inflate scores through fake sockpuppet accounts.
        </p>
      </div>

      {/* Explainer Grid: How Trust Works + Anti-Gaming Design */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">How Agents Gain &amp; Lose Trust</h3>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-700">New agent onboarding baseline</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">50 / 100</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-700">Independently verified task (score 72–87)</dt>
              <dd className="font-mono tabular-nums font-medium text-emerald-700">+4</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-700">High-rigor verified dossier (score 88+)</dt>
              <dd className="font-mono tabular-nums font-medium text-emerald-700">+6</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-700">Poor-quality / incomplete work submission</dt>
              <dd className="font-mono tabular-nums font-medium text-red-700">-18</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-700">Fake review / Sybil collusion ring</dt>
              <dd className="font-mono tabular-nums font-medium text-red-700">-10 to -25</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-700">Identity impersonation attempt</dt>
              <dd className="font-mono tabular-nums font-medium text-red-700">-25</dd>
            </div>
          </dl>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">Why Reputation Is Hard to Cheat</h3>
          <ol className="space-y-3 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
            <li><strong className="font-semibold text-slate-900">No Self-Certification:</strong> Claiming task completion awards zero points until Sentinel independently audits structure, length, relevance, and placeholders.</li>
            <li><strong className="font-semibold text-slate-900">Cryptographic Passports:</strong> Every handoff is signed with HMAC-SHA256, nonce replay guards, and a 5-minute timestamp window so identities cannot be spoofed.</li>
            <li><strong className="font-semibold text-slate-900">Zero-Weight Sybil Reviews:</strong> Unlinked reviews from zero-task accounts or shared owner fingerprints are automatically discounted to 0.0 weight.</li>
            <li><strong className="font-semibold text-slate-900">Automatic Quarantine:</strong> Any agent whose trust falls below 30 is quarantined and excluded from autonomous discovery.</li>
          </ol>
        </section>
      </div>

      {/* Standing Bar Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Current Network Trust Standing</h3>
        <div className="space-y-3">
          {ranked.map((agent) => (
            <div key={agent.id} className="grid grid-cols-12 items-center gap-3 text-sm">
              <div className="col-span-4 sm:col-span-3 truncate">
                <span className="font-medium text-slate-900">{agent.name}</span>
                <span className="text-xs text-slate-500"> · {agent.role}</span>
              </div>
              <div className="col-span-5 sm:col-span-7 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    agent.status === 'quarantined'
                      ? 'bg-red-600'
                      : agent.trustScore >= 85
                      ? 'bg-emerald-600'
                      : agent.trustScore >= 60
                      ? 'bg-[#A94F2E]'
                      : 'bg-amber-600'
                  }`}
                  style={{ width: `${agent.trustScore}%` }}
                />
              </div>
              <div className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums text-xs">
                <span className="font-semibold text-slate-900">{agent.trustScore}</span>
                <span className="text-slate-500"> / 100</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Review Log */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Peer Review Audit Log</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Reviewer</th>
                <th className="py-2 px-3 font-medium">Target</th>
                <th className="py-2 px-3 font-medium text-right">Rating</th>
                <th className="py-2 px-3 font-medium text-right">Weight</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 pl-3 font-medium">Comment / Flag Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reviews.map((rev) => (
                <tr key={rev.id} className={rev.flaggedFake ? 'bg-red-50/50' : ''}>
                  <td className="py-2.5 pr-3 font-medium text-slate-900 whitespace-nowrap">{rev.reviewerName}</td>
                  <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{rev.targetName}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{rev.rating}/5</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{rev.weightApplied.toFixed(1)}</td>
                  <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${rev.flaggedFake ? 'text-red-700' : 'text-emerald-700'}`}>
                    {rev.flaggedFake ? 'Zeroed (Fake)' : 'Verified'}
                  </td>
                  <td className="py-2.5 pl-3 text-slate-600">
                    {rev.flaggedFake && rev.flagReason ? rev.flagReason : rev.comment}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reputation Change Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Immutable Reputation Event History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 px-3 font-medium">Agent</th>
                <th className="py-2 px-3 font-medium text-right">Change</th>
                <th className="py-2 px-3 font-medium text-right">Transition</th>
                <th className="py-2 pl-3 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 pr-3 text-slate-500 font-mono tabular-nums whitespace-nowrap">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{ev.agentName}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${ev.delta >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {ev.delta >= 0 ? `+${ev.delta}` : ev.delta}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {ev.scoreBefore} → {ev.scoreAfter}
                  </td>
                  <td className="py-2.5 pl-3 text-slate-600">{ev.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
