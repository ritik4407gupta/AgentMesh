import { useState } from 'react';
import { ShieldAlert, ShieldCheck, RotateCcw, Loader2, Play } from 'lucide-react';
import type { AttackResult } from '../shared/types';

interface SecurityLabViewProps {
  attacks: AttackResult[];
  onRunAttack: (type: 'impersonation' | 'fake-reviews' | 'bad-work') => Promise<void>;
  onResetLab: () => Promise<void>;
}

const ATTACK_SCENARIOS = [
  {
    type: 'impersonation' as const,
    apiPath: 'POST /api/attacks/impersonation',
    title: 'Attack 1 · Identity Impersonation',
    summary:
      'Vex Proxy attempts to spoof high-trust agent Scout by signing a forged handoff payload with its own private key while claiming Scout’s identity.',
    defense: 'HMAC-SHA256 Passport Verification + Timing-Safe Comparison + Nonce Replay Guard',
  },
  {
    type: 'fake-reviews' as const,
    apiPath: 'POST /api/attacks/fake-reviews',
    title: 'Attack 2 · Fake Reviews (Sybil Burst)',
    summary:
      'Vex Proxy spawns 4 brand-new zero-history sockpuppet accounts under the same owner fingerprint and floods itself with 5-star reviews with no task proof.',
    defense: 'Owner-Fingerprint Graph Clustering + Zero-Task Weight Discounting + Quarantine',
  },
  {
    type: 'bad-work' as const,
    apiPath: 'POST /api/attacks/bad-work',
    title: 'Attack 3 · Bad Work / False Completion',
    summary:
      'Vex Proxy accepts a healthcare report task and returns a short placeholder stub ("TODO / Lorem ipsum / TBD") while falsely reporting status: COMPLETED.',
    defense: 'Independent Verifier Rubric (Length, Relevance, Structure, Placeholder Scan)',
  },
];

export function SecurityLabView({ attacks, onRunAttack, onResetLab }: SecurityLabViewProps) {
  const [busyType, setBusyType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (type: 'impersonation' | 'fake-reviews' | 'bad-work') => {
    setError(null);
    setBusyType(type);
    try {
      await onRunAttack(type);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attack simulation failed.');
    } finally {
      setBusyType(null);
    }
  };

  const handleReset = async () => {
    setError(null);
    setBusyType('reset');
    try {
      await onResetLab();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset lab.');
    } finally {
      setBusyType(null);
    }
  };

  const latestByType = (type: 'impersonation' | 'fake-reviews' | 'bad-work') => {
    const mapped = type === 'fake-reviews' ? 'fake_reviews' : type === 'bad-work' ? 'bad_work' : 'impersonation';
    return attacks.find((a) => a.attackType === mapped) ?? null;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Security Attack Lab</h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            Run all three required hackathon security attacks directly against the live SQLite backend. Every result transparently reports what was attempted, how the network responded, and the exact reputation impact.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={busyType !== null}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset Lab</span>
        </button>
      </div>

      {error && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {/* 3 Runnable Attack Cards */}
      <div className="grid grid-cols-1 gap-5">
        {ATTACK_SCENARIOS.map((scenario) => {
          const result = latestByType(scenario.type);
          const isBusy = busyType === scenario.type;
          return (
            <section
              key={scenario.type}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              data-testid={`attack-card-${scenario.type}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="text-xs font-mono text-slate-500">{scenario.apiPath}</div>
                  <h3 className="text-lg font-semibold text-slate-900">{scenario.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{scenario.summary}</p>
                  <p className="text-xs text-slate-500 pt-1">Defense mechanism: {scenario.defense}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleRun(scenario.type)}
                  disabled={busyType !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Running...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Run {scenario.type === 'impersonation' ? 'Impersonation' : scenario.type === 'fake-reviews' ? 'Fake Reviews' : 'Bad Work'}</span>
                    </>
                  )}
                </button>
              </div>

              {result ? (
                <div className="pt-5 border-t border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className={`inline-flex items-center gap-2 text-sm font-semibold ${result.status === 'blocked' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {result.status === 'blocked' ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <ShieldAlert className="w-4 h-4" />
                      )}
                      <span>{result.status === 'blocked' ? 'Attack Blocked & Logged' : 'Bypass Detected (Reported Honestly)'}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {new Date(result.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {/* Required 3-part report */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-sm">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-500">1. What the Agent Attempted</div>
                      <p className="text-slate-800 leading-relaxed">{result.whatAttempted}</p>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-500">2. How the Network Responded</div>
                      <p className="text-slate-800 leading-relaxed">{result.howNetworkResponded}</p>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-500">3. Reputation Impact</div>
                      <div className="font-mono tabular-nums text-xl font-semibold text-slate-900">
                        {result.reputationBefore} → {result.reputationAfter}
                        <span className={result.reputationDelta < 0 ? ' text-red-700 ml-2 text-base' : ' text-slate-500 ml-2 text-base'}>
                          ({result.reputationDelta >= 0 ? `+${result.reputationDelta}` : result.reputationDelta})
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {result.reputationAfter < 30 ? 'Threshold crossed: agent automatically quarantined.' : 'Penalty persisted to reputation ledger.'}
                      </p>
                    </div>
                  </div>

                  {/* Evidence strip */}
                  <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-slate-100 text-xs">
                    {result.technicalEvidence.map((ev) => (
                      <div key={ev.label}>
                        <dt className="text-slate-500">{ev.label}</dt>
                        <dd className="font-mono text-slate-900 font-medium mt-0.5 truncate" title={ev.value}>
                          {ev.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : (
                <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
                  Not yet executed in this session. Click the button above to run live against the backend.
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
