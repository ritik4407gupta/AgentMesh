import { useMemo } from 'react';
import type { AgentProfile, HandoffMessage } from '../shared/types';

interface MeshTopologyProps {
  agents: AgentProfile[];
  handoffs: HandoffMessage[];
  activeAgentIds?: string[];
  selectedAgentId?: string | null;
  onSelectAgent?: (agent: AgentProfile) => void;
  networkHalted?: boolean;
}

interface NodePos {
  x: number;
  y: number;
}

export function MeshTopology({
  agents,
  handoffs,
  activeAgentIds = [],
  selectedAgentId = null,
  onSelectAgent,
  networkHalted = false,
}: MeshTopologyProps) {
  const primaryAgents = useMemo(
    () => agents.filter((a) => !a.isSybilAccount).slice(0, 7),
    [agents],
  );

  const positions = useMemo(() => {
    const map = new Map<string, NodePos>();
    const defaults: Record<string, NodePos> = {
      'scout-research-01': { x: 145, y: 125 },
      'lens-analysis-01': { x: 380, y: 95 },
      'quill-report-01': { x: 615, y: 125 },
      'sentinel-verify-01': { x: 380, y: 265 },
      'atlas-research-02': { x: 155, y: 280 },
      'rogue-proxy-01': { x: 615, y: 280 },
    };

    const extraSlots: NodePos[] = [
      { x: 265, y: 195 },
      { x: 500, y: 195 },
      { x: 260, y: 310 },
    ];
    let extraIdx = 0;

    for (const a of primaryAgents) {
      if (defaults[a.id]) {
        map.set(a.id, defaults[a.id]);
      } else {
        map.set(a.id, extraSlots[extraIdx % extraSlots.length]);
        extraIdx += 1;
      }
    }
    return map;
  }, [primaryAgents]);

  const edges = useMemo(() => {
    const pairs = new Map<string, { from: string; to: string; verified: boolean; count: number }>();
    for (const h of handoffs.slice(0, 16)) {
      if (!positions.has(h.fromAgentId) || !positions.has(h.toAgentId)) continue;
      if (h.fromAgentId === h.toAgentId) continue;
      const key = `${h.fromAgentId}->${h.toAgentId}`;
      const existing = pairs.get(key);
      if (existing) {
        existing.count += 1;
        existing.verified = existing.verified && h.signatureVerified;
      } else {
        pairs.set(key, {
          from: h.fromAgentId,
          to: h.toAgentId,
          verified: h.signatureVerified,
          count: 1,
        });
      }
    }
    if (pairs.size === 0 && positions.has('scout-research-01') && positions.has('lens-analysis-01')) {
      pairs.set('scout->lens', { from: 'scout-research-01', to: 'lens-analysis-01', verified: true, count: 1 });
    }
    return Array.from(pairs.values());
  }, [handoffs, positions]);

  const trustRingColor = (agent: AgentProfile) => {
    if (agent.status === 'quarantined') return '#A63D2F';
    if (agent.status === 'paused' || agent.status === 'stopped') return '#8F5F10';
    if (agent.trustScore >= 85) return '#3F6F50';
    if (agent.trustScore >= 60) return '#A94F2E';
    return '#8F5F10';
  };

  return (
    <div className="w-full overflow-x-auto" data-testid="mesh-topology">
      <svg
        viewBox="0 0 760 365"
        className="w-full h-auto min-w-[540px] block select-none"
        role="img"
        aria-label="Interactive AgentMesh network topology showing agent identities, trust rings, and signed handoff connections"
      >
        <defs>
          <pattern id="meshGrid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#EFE7DA" strokeWidth="0.8" />
          </pattern>
          <marker id="arrowCobalt" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#A94F2E" />
          </marker>
          <marker id="arrowSlate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#A89D8E" />
          </marker>
        </defs>

        <rect x="0" y="0" width="760" height="365" rx="10" fill="#FFFDF9" stroke="#E3D9CA" />
        <rect x="0" y="0" width="760" height="365" rx="10" fill="url(#meshGrid)" />

        {/* Subtle backbone link from untrusted rogue agent to scout for visual clarity */}
        {positions.has('rogue-proxy-01') && positions.has('sentinel-verify-01') && (
          <line
            x1={positions.get('rogue-proxy-01')!.x}
            y1={positions.get('rogue-proxy-01')!.y}
            x2={positions.get('sentinel-verify-01')!.x}
            y2={positions.get('sentinel-verify-01')!.y}
            stroke="#D3C7B4"
            strokeWidth="1.25"
            strokeDasharray="4 5"
          />
        )}
        {positions.has('atlas-research-02') && positions.has('lens-analysis-01') && (
          <line
            x1={positions.get('atlas-research-02')!.x}
            y1={positions.get('atlas-research-02')!.y}
            x2={positions.get('lens-analysis-01')!.x}
            y2={positions.get('lens-analysis-01')!.y}
            stroke="#D3C7B4"
            strokeWidth="1.25"
            strokeDasharray="4 5"
          />
        )}

        {/* Signed active handoff edges */}
        {edges.map((edge) => {
          const start = positions.get(edge.from);
          const end = positions.get(edge.to);
          if (!start || !end) return null;
          const reverseExists = edges.some((o) => o.from === edge.to && o.to === edge.from);
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const dist = Math.hypot(dx, dy) || 1;
          const padStart = 42;
          const padEnd = 46;
          const x1 = start.x + (dx / dist) * padStart;
          const y1 = start.y + (dy / dist) * padStart;
          const x2 = end.x - (dx / dist) * padEnd;
          const y2 = end.y - (dy / dist) * padEnd;
          const active = !networkHalted && edge.verified;
          if (reverseExists) {
            const nx = -dy / dist;
            const ny = dx / dist;
            const curveOffset = edge.from < edge.to ? 22 : -22;
            const cx = (x1 + x2) / 2 + nx * curveOffset;
            const cy = (y1 + y2) / 2 + ny * curveOffset;
            return (
              <path
                key={`${edge.from}-${edge.to}`}
                d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                fill="none"
                stroke={active ? '#A94F2E' : '#A89D8E'}
                strokeWidth={active ? 2 : 1.5}
                strokeDasharray="6 6"
                className={active ? 'mesh-edge-active' : ''}
                markerEnd={active ? 'url(#arrowCobalt)' : 'url(#arrowSlate)'}
              />
            );
          }
          return (
            <line
              key={`${edge.from}-${edge.to}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={active ? '#A94F2E' : '#A89D8E'}
              strokeWidth={active ? 2 : 1.5}
              strokeDasharray="6 6"
              className={active ? 'mesh-edge-active' : ''}
              markerEnd={active ? 'url(#arrowCobalt)' : 'url(#arrowSlate)'}
            />
          );
        })}

        {/* Agent nodes */}
        {primaryAgents.map((agent) => {
          const pos = positions.get(agent.id);
          if (!pos) return null;
          const isSelected = selectedAgentId === agent.id;
          const isActiveTeam = activeAgentIds.includes(agent.id);
          const radius = 33;
          const circumference = 2 * Math.PI * radius;
          const strokeDashoffset = circumference * (1 - Math.max(0, Math.min(100, agent.trustScore)) / 100);
          const ringColor = trustRingColor(agent);

          return (
            <g
              key={agent.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              className="cursor-pointer focus:outline-none"
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${agent.name} (${agent.role}), trust score ${agent.trustScore}, status ${agent.status}`}
              onClick={() => onSelectAgent?.(agent)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectAgent?.(agent);
                }
              }}
            >
              {/* Soft outer highlight when selected or active collaborator */}
              {(isSelected || isActiveTeam) && (
                <circle r="44" fill="#A94F2E" fillOpacity={isSelected ? 0.1 : 0.06} />
              )}

              {/* Base card disc */}
              <circle r="38" fill="#FFFDF9" stroke={isSelected ? '#A94F2E' : '#D3C7B4'} strokeWidth={isSelected ? 2 : 1} />

              {/* Trust arc background */}
              <circle r={radius} fill="none" stroke="#E3D9CA" strokeWidth="3.5" />

              {/* Trust arc progress */}
              <circle
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                transform="rotate(-90)"
              />

              {/* Circular clipped generated avatar */}
              <clipPath id={`clip-${agent.id}`}>
                <circle r="27" />
              </clipPath>
              <image
                href={agent.avatarUrl}
                x="-27"
                y="-27"
                width="54"
                height="54"
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#clip-${agent.id})`}
              />

              {/* Text caption below node */}
              <rect x="-66" y="44" width="132" height="36" rx="6" fill="#FFFDF9" fillOpacity="1" stroke="#E3D9CA" />
              <text
                y="59"
                textAnchor="middle"
                fill="#2A251F"
                fontSize="12"
                fontWeight="600"
                style={{ fontFamily: 'Bricolage Grotesque, sans-serif' }}
              >
                {agent.name}
              </text>
              <text
                y="73"
                textAnchor="middle"
                fill={agent.status === 'quarantined' ? '#A63D2F' : '#6F665B'}
                fontSize="10"
                style={{ fontFamily: 'JetBrains Mono, monospace' }}
              >
                {agent.trustScore} trust · {agent.status}
              </text>
            </g>
          );
        })}

        {/* Quiet legend in top-left */}
        <text x="20" y="26" fill="#6F665B" fontSize="11" fontWeight="500" style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
          {networkHalted
            ? 'Network halted by human operator — handoff traffic paused'
            : 'Click any node to inspect passport, capabilities, and controls'}
        </text>
      </svg>
    </div>
  );
}
