import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Database,
  Globe,
  Play,
  RefreshCw,
  Terminal,
  Wrench,
} from 'lucide-react';
import { api } from '../api';
import type { McpStatus } from '../types';
import { MarkdownView } from './MarkdownView';

interface Props {
  mcpStatus: McpStatus | null;
  onRefreshStatus: () => Promise<void>;
}

export function McpConsoleView({ mcpStatus, onRefreshStatus }: Props) {
  const [subTab, setSubTab] = useState<'tools' | 'resources' | 'prompts' | 'logs'>('tools');
  const [selectedTool, setSelectedTool] = useState<string>('get_school_overview');
  const [toolArgsJson, setToolArgsJson] = useState<string>('{\n  "format": "markdown"\n}');
  const [toolOutput, setToolOutput] = useState<{
    text: string;
    isError: boolean;
    durationMs: number;
  } | null>(null);
  const [runningTool, setRunningTool] = useState(false);

  const [resourceUri, setResourceUri] = useState('wonmook://overview');
  const [resourceOut, setResourceOut] = useState<{
    uri: string;
    mimeType?: string;
    text: string;
    durationMs: number;
  } | null>(null);
  const [loadingResource, setLoadingResource] = useState(false);

  const [promptName, setPromptName] = useState('school_profile_briefing');
  const [promptArgs, setPromptArgs] = useState<Record<string, string>>({ year: '2026', subject: '수학' });
  const [promptOut, setPromptOut] = useState<{
    messages: Array<{ role: string; text: string }>;
    durationMs: number;
  } | null>(null);

  const [serverPathInput, setServerPathInput] = useState(mcpStatus?.serverPath ?? '');
  const [reconnecting, setReconnecting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedRemote, setCopiedRemote] = useState(false);

  const remoteMcpUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${mcpStatus?.remoteHttpEndpoint ?? '/api/mcp'}`
      : '/api/mcp';

  const handleCopyRemote = async () => {
    try {
      await navigator.clipboard.writeText(remoteMcpUrl);
      setCopiedRemote(true);
      setTimeout(() => setCopiedRemote(false), 1800);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (mcpStatus?.serverPath && !serverPathInput) {
      setServerPathInput(mcpStatus.serverPath);
    }
  }, [mcpStatus?.serverPath]);

  const currentToolDef = mcpStatus?.tools.find((t) => t.name === selectedTool);

  const selectTool = (name: string) => {
    setSelectedTool(name);
    setToolOutput(null);
    const def = mcpStatus?.tools.find((t) => t.name === name);
    const sample: Record<string, unknown> = {};
    if (name === 'get_disclosure_item') {
      sample.item = '3-가-3';
      sample.year = '2026';
    } else if (name === 'get_category_disclosures') {
      sample.category = '예결산현황';
      sample.year = '2026';
    } else if (name === 'compare_disclosure_years') {
      sample.item = '13-다';
    } else if (name === 'search_schoolinfo') {
      sample.query = '수행평가';
      sample.year = '2026';
      sample.limit = 10;
    } else if (name === 'list_attachments') {
      sample.item = '1-가';
      sample.year = '2026';
    } else if (name === 'get_attachment_content') {
      sample.attachment_id = '12_2026_1_1';
      sample.limit = 2000;
    } else if (name === 'get_academic_schedule') {
      sample.year = '2026';
      sample.month = '05';
    } else if (name === 'get_school_meals') {
      sample.from_date = '2026-05-01';
      sample.to_date = '2026-05-08';
    } else if (name === 'sync_schoolinfo') {
      sample.items = ['3-가-3'];
      sample.years = ['2026'];
      sample.download_attachments = false;
    } else if (def?.inputSchema?.properties?.format) {
      sample.format = 'markdown';
    }
    setToolArgsJson(JSON.stringify(sample, null, 2));
  };

  const handleRunTool = async () => {
    setRunningTool(true);
    setStatusMsg(null);
    try {
      const parsed = toolArgsJson.trim() ? JSON.parse(toolArgsJson) : {};
      const res = await api.callMcpTool(selectedTool, parsed);
      setToolOutput({ text: res.text, isError: res.isError, durationMs: res.durationMs });
      await onRefreshStatus();
    } catch (err) {
      setToolOutput({
        text: err instanceof Error ? err.message : String(err),
        isError: true,
        durationMs: 0,
      });
    } finally {
      setRunningTool(false);
    }
  };

  const handleReadResource = async (uriToRead = resourceUri) => {
    setLoadingResource(true);
    setResourceUri(uriToRead);
    try {
      const res = await api.readMcpResource(uriToRead);
      setResourceOut(res);
      await onRefreshStatus();
    } catch (err) {
      setResourceOut({
        uri: uriToRead,
        text: err instanceof Error ? err.message : String(err),
        durationMs: 0,
      });
    } finally {
      setLoadingResource(false);
    }
  };

  const handleGetPrompt = async () => {
    const args: Record<string, string> = {};
    if (promptName === 'school_profile_briefing') {
      args.year = promptArgs.year || '2026';
    } else if (promptName === 'analyze_subject_evaluation') {
      args.subject = promptArgs.subject || '수학';
      args.year = promptArgs.year || '2026';
    }
    const res = await api.getMcpPrompt(promptName, args);
    setPromptOut(res);
    await onRefreshStatus();
  };

  const handleReconnect = async () => {
    setReconnecting(true);
    setStatusMsg(null);
    try {
      await api.reconnectMcp(serverPathInput || undefined);
      await onRefreshStatus();
      setStatusMsg('MCP 서버에 다시 연결되었습니다.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setReconnecting(false);
    }
  };

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Protocol<small>Model Context Protocol · stdio inspector</small>
            </span>
            <h2>원묵고등학교 MCP 서버 콘솔</h2>
          </div>
          <p className="lead">
            실제 <code className="mono">StdioClientTransport</code>로 연결된{' '}
            <code className="mono">wonmook-highschool</code> MCP 서버의 11개 도구, 리소스, 프롬프트, 호출 로그를 실시간 제어합니다.
          </p>
        </div>

        {/* Connection Banner */}
        <div className="card card-dark" style={{ marginBottom: '1.25rem', display: 'grid', gap: '0.9rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <span className={`mcp-dot${mcpStatus?.connected ? '' : ' off'}`} />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, color: '#fff', fontSize: '1.05rem' }}>
                    {mcpStatus?.serverName ?? 'wonmook-highschool-schoolinfo'}
                  </span>
                  <span className="badge mono" style={{ background: 'rgba(226, 182, 85, 0.2)', color: '#E2B655' }}>
                    {mcpStatus?.transportMode === 'in-memory' ? 'In-Memory MCP (Serverless)' : 'Stdio MCP'}
                  </span>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#A9BDB2', marginTop: '0.15rem' }}>
                  {mcpStatus?.connected
                    ? `연결됨 (${mcpStatus.counts.tools} Tools · ${mcpStatus.counts.resources} Resources · ${mcpStatus.counts.resourceTemplates} Templates · ${mcpStatus.counts.prompts} Prompts)`
                    : `연결 끊김: ${mcpStatus?.lastError ?? '알 수 없음'}`}
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onRefreshStatus}>
              <RefreshCw size={14} />
              <span>상태 새로고침</span>
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              padding: '0.65rem 0.9rem',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, flexWrap: 'wrap' }}>
              <Globe size={15} color="#E2B655" />
              <span style={{ fontSize: '0.8rem', color: '#A9BDB2' }}>원격 Streamable HTTP MCP:</span>
              <code className="mono" style={{ fontSize: '0.8rem', color: '#fff' }}>
                {remoteMcpUrl}
              </code>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopyRemote}>
              {copiedRemote ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedRemote ? '주소 복사됨' : '엔드포인트 복사'}</span>
            </button>
          </div>

          {!mcpStatus?.isServerless && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                className="input mono"
                style={{
                  flex: '1 1 320px',
                  background: 'rgba(255,255,255,0.08)',
                  borderColor: 'rgba(255,255,255,0.2)',
                  color: '#EEF3EF',
                  fontSize: '0.8rem',
                }}
                value={serverPathInput}
                onChange={(e) => setServerPathInput(e.target.value)}
                placeholder="MCP 서버 진입점 경로 (dist/index.js)"
              />
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={handleReconnect}
                disabled={reconnecting}
              >
                {reconnecting ? '연결 중...' : 'MCP 서버 재연결'}
              </button>
            </div>
          )}
          {statusMsg && (
            <div style={{ fontSize: '0.82rem', color: '#E2B655' }}>{statusMsg}</div>
          )}
        </div>

        {/* Sub-tabs */}
        <div style={{ marginBottom: '1.2rem' }}>
          <div className="pill-tabs">
            <button type="button" className={`pill-tab${subTab === 'tools' ? ' active' : ''}`} onClick={() => setSubTab('tools')}>
              <Wrench size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              도구 실행 ({mcpStatus?.counts.tools ?? 11})
            </button>
            <button type="button" className={`pill-tab${subTab === 'resources' ? ' active' : ''}`} onClick={() => setSubTab('resources')}>
              <Database size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              리소스 탐색
            </button>
            <button type="button" className={`pill-tab${subTab === 'prompts' ? ' active' : ''}`} onClick={() => setSubTab('prompts')}>
              <Terminal size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              프롬프트 ({mcpStatus?.counts.prompts ?? 2})
            </button>
            <button type="button" className={`pill-tab${subTab === 'logs' ? ' active' : ''}`} onClick={() => setSubTab('logs')}>
              <Activity size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              실시간 호출 로그 ({mcpStatus?.callLogs.length ?? 0})
            </button>
          </div>
        </div>

        {/* 1. TOOLS PLAYGROUND */}
        {subTab === 'tools' && (
          <div className="split-sidebar">
            <aside className="card" style={{ padding: '0.9rem', display: 'grid', gap: '0.35rem' }}>
              <div className="muted" style={{ fontSize: '0.78rem', fontWeight: 600, padding: '0.2rem 0.4rem' }}>
                등록된 MCP 도구 (11)
              </div>
              {(mcpStatus?.tools ?? []).map((t) => {
                const active = t.name === selectedTool;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => selectTool(t.name)}
                    style={{
                      textAlign: 'left',
                      padding: '0.62rem 0.75rem',
                      borderRadius: 11,
                      border: 0,
                      background: active ? 'var(--pine)' : 'var(--bg)',
                      color: active ? '#fff' : 'var(--ink)',
                      cursor: 'pointer',
                    }}
                  >
                    <div className="mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: active ? '#E2B655' : 'var(--accent-ink)' }}>
                      {t.name}
                    </div>
                    <div style={{ fontSize: '0.76rem', opacity: active ? 0.85 : 0.72, marginTop: '0.15rem' }}>
                      {t.title || t.description?.slice(0, 40)}
                    </div>
                  </button>
                );
              })}
            </aside>

            <div style={{ minWidth: 0, display: 'grid', gap: '1rem' }}>
              <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
                <div>
                  <span className="badge badge-pine mono">{selectedTool}</span>
                  <h3 style={{ fontSize: '1.25rem', marginTop: '0.4rem' }}>
                    {currentToolDef?.title || selectedTool}
                  </h3>
                  <p className="muted" style={{ fontSize: '0.86rem', marginTop: '0.25rem' }}>
                    {currentToolDef?.description}
                  </p>
                </div>

                {currentToolDef?.inputSchema?.properties && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                    {Object.entries(currentToolDef.inputSchema.properties).map(([k, v]) => (
                      <span key={k} className="badge mono" title={v.description}>
                        {k}: {v.type}
                        {currentToolDef.inputSchema.required?.includes(k) ? '*' : ''}
                      </span>
                    ))}
                  </div>
                )}

                <div>
                  <label className="muted" style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                    Arguments (JSON)
                  </label>
                  <textarea
                    className="input mono"
                    rows={6}
                    style={{ width: '100%', fontSize: '0.84rem', lineHeight: 1.5 }}
                    value={toolArgsJson}
                    onChange={(e) => setToolArgsJson(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-pine"
                    onClick={handleRunTool}
                    disabled={runningTool}
                  >
                    <Play size={15} />
                    <span>{runningTool ? 'MCP 호출 중...' : 'MCP 도구 실행'}</span>
                  </button>
                  {toolOutput && (
                    <span className={`badge mono ${toolOutput.isError ? 'badge-red' : 'badge-gold'}`}>
                      {toolOutput.isError ? 'ERROR' : 'OK'} · {toolOutput.durationMs}ms · {toolOutput.text.length.toLocaleString()}자
                    </span>
                  )}
                </div>
              </div>

              {toolOutput && (
                <div className="card">
                  <div className="eyebrow" style={{ marginBottom: '0.6rem' }}>Tool Response</div>
                  {toolOutput.text.trim().startsWith('{') || toolOutput.text.trim().startsWith('[') ? (
                    <pre className="doc-pre mono" style={{ fontSize: '0.78rem', maxHeight: 520, overflow: 'auto' }}>
                      {toolOutput.text}
                    </pre>
                  ) : (
                    <MarkdownView markdown={toolOutput.text} />
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. RESOURCES BROWSER */}
        {subTab === 'resources' && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {[
                  'wonmook://overview',
                  'wonmook://catalog',
                  'wonmook://schedule',
                  'wonmook://meals',
                  'wonmook://disclosure/03',
                  'wonmook://attachment/12_2026_1_1',
                ].map((uri) => (
                  <button
                    key={uri}
                    type="button"
                    className={`btn btn-sm ${resourceUri === uri ? 'btn-pine' : 'btn-outline'} mono`}
                    onClick={() => handleReadResource(uri)}
                  >
                    {uri}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  type="text"
                  className="input mono"
                  style={{ flex: 1, fontSize: '0.86rem' }}
                  value={resourceUri}
                  onChange={(e) => setResourceUri(e.target.value)}
                  placeholder="wonmook://..."
                />
                <button
                  type="button"
                  className="btn btn-pine"
                  onClick={() => handleReadResource(resourceUri)}
                  disabled={loadingResource}
                >
                  {loadingResource ? '읽는 중...' : 'readResource'}
                </button>
              </div>
            </div>

            {resourceOut && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem' }}>
                  <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-ink)' }}>
                    {resourceOut.uri}
                  </span>
                  <span className="badge mono">
                    {resourceOut.mimeType ?? 'text/plain'} · {resourceOut.durationMs}ms · {resourceOut.text.length.toLocaleString()}자
                  </span>
                </div>
                <pre className="doc-pre mono" style={{ fontSize: '0.78rem', maxHeight: 540, overflow: 'auto' }}>
                  {resourceOut.text.slice(0, 35000)}
                  {resourceOut.text.length > 35000 ? '\n\n... (미리보기 35,000자까지만 표시)' : ''}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* 3. PROMPTS */}
        {subTab === 'prompts' && (
          <div className="card" style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {(mcpStatus?.prompts ?? []).map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className={`btn btn-sm ${promptName === p.name ? 'btn-pine' : 'btn-outline'} mono`}
                  onClick={() => setPromptName(p.name)}
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <input
                type="text"
                className="input"
                value={promptArgs.year || ''}
                onChange={(e) => setPromptArgs((prev) => ({ ...prev, year: e.target.value }))}
                placeholder="year (예: 2026)"
              />
              {promptName === 'analyze_subject_evaluation' && (
                <input
                  type="text"
                  className="input"
                  value={promptArgs.subject || ''}
                  onChange={(e) => setPromptArgs((prev) => ({ ...prev, subject: e.target.value }))}
                  placeholder="subject (예: 수학)"
                />
              )}
              <button type="button" className="btn btn-pine" onClick={handleGetPrompt}>
                getPrompt 실행
              </button>
            </div>

            {promptOut && (
              <div style={{ display: 'grid', gap: '0.6rem' }}>
                <span className="badge badge-gold mono" style={{ width: 'fit-content' }}>
                  응답 {promptOut.durationMs}ms
                </span>
                {promptOut.messages.map((m, i) => (
                  <pre key={i} className="doc-pre">
                    [{m.role}]{'\n'}
                    {m.text}
                  </pre>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. LIVE CALL LOGS */}
        {subTab === 'logs' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>시각</th>
                  <th>유형</th>
                  <th>대상</th>
                  <th>인자</th>
                  <th>소요</th>
                  <th>크기</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {(mcpStatus?.callLogs ?? []).map((log) => (
                  <tr key={log.id}>
                    <td className="mono num muted" style={{ whiteSpace: 'nowrap', fontSize: '0.76rem' }}>
                      {new Date(log.timestamp).toLocaleTimeString('ko-KR')}
                    </td>
                    <td>
                      <span className={`badge ${log.kind === 'tool' ? 'badge-pine' : log.kind === 'resource' ? 'badge-gold' : ''}`}>
                        {log.kind}
                      </span>
                    </td>
                    <td className="mono" style={{ fontWeight: 600, fontSize: '0.8rem' }}>{log.name}</td>
                    <td className="mono muted" style={{ fontSize: '0.75rem', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {log.args ? JSON.stringify(log.args) : '-'}
                    </td>
                    <td className="mono num" style={{ whiteSpace: 'nowrap' }}>{log.durationMs}ms</td>
                    <td className="mono num muted" style={{ whiteSpace: 'nowrap' }}>
                      {(log.responseBytes / 1024).toFixed(1)}KB
                    </td>
                    <td>
                      <span className={`badge ${log.ok ? 'badge-gold' : 'badge-red'}`}>
                        {log.ok ? 'OK' : 'ERR'}
                      </span>
                    </td>
                  </tr>
                ))}
                {(mcpStatus?.callLogs ?? []).length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }} className="muted">
                      아직 기록된 MCP 호출 로그가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
