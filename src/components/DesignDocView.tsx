import { useEffect, useState } from 'react';
import { Download, Copy, Check, FileText } from 'lucide-react';

export function DesignDocView() {
  const [markdown, setMarkdown] = useState('');
  const [setupGuide, setSetupGuide] = useState('');
  const [tab, setTab] = useState<'design' | 'setup'>('design');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/design-doc')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load design document.');
        return res.json();
      })
      .then((data: { markdown: string; setupGuide: string }) => {
        if (active) {
          setMarkdown(data.markdown);
          setSetupGuide(data.setupGuide);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Load error.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentContent = tab === 'design' ? markdown : setupGuide;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(currentContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([currentContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tab === 'design' ? 'ONE_PAGE_DESIGN_DOC.md' : 'SETUP_GUIDE.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Submission Pack &amp; Design Document</h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            Live One-Page Design Document populated with your latest security attack results, plus one-click download of the complete working source code archive (excluding secrets).
          </p>
        </div>

        <a
          href="/api/export/zip"
          download="agentmesh-hackathon-submission.zip"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#A94F2E] hover:bg-[#8C3F23] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Download Code (.zip)</span>
        </a>
      </div>

      {/* Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Document view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'design'}
            onClick={() => setTab('design')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'design' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            One-Page Design Doc
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'setup'}
            onClick={() => setTab('setup')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'setup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            How to Start Guide
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Save .md</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading latest document...
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 overflow-x-auto">
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800 max-w-4xl">
            {currentContent}
          </pre>
        </div>
      )}
    </div>
  );
}
