import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileText, Search, X } from 'lucide-react';
import { api } from '../api';
import type { AttachmentContentResponse } from '../types';

interface Props {
  attachmentId: string | null;
  initialHighlight?: string;
  onClose: () => void;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function AttachmentModal({ attachmentId, initialHighlight = '', onClose }: Props) {
  const [doc, setDoc] = useState<AttachmentContentResponse | null>(null);
  const [fullText, setFullText] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [findTerm, setFindTerm] = useState(initialHighlight);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setFindTerm(initialHighlight);
  }, [initialHighlight, attachmentId]);

  useEffect(() => {
    if (!attachmentId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDoc(null);
    setFullText('');

    api
      .getAttachmentContent(attachmentId, 0, 16000)
      .then((res) => {
        if (cancelled) return;
        setDoc(res);
        setFullText(res.text);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attachmentId]);

  useEffect(() => {
    if (!attachmentId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [attachmentId, onClose]);

  const handleLoadMore = async () => {
    if (!attachmentId || !doc?.nextOffset || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await api.getAttachmentContent(attachmentId, doc.nextOffset, 18000);
      setDoc(more);
      setFullText((prev) => prev + more.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCopy = async () => {
    if (!fullText) return;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const highlightedNodes = useMemo(() => {
    const q = findTerm.trim();
    if (!q || !fullText) return { nodes: fullText, count: 0 };
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return { nodes: fullText, count: 0 };
    const re = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
    const parts = fullText.split(re);
    let count = 0;
    const nodes = parts.map((part, i) => {
      if (i % 2 === 1) {
        count++;
        return (
          <mark key={i} className="hl">
            {part}
          </mark>
        );
      }
      return part;
    });
    return { nodes, count };
  }, [fullText, findTerm]);

  if (!attachmentId) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="첨부문서 원문 뷰어"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <FileText size={16} color="#E2B655" />
              <span className="mono" style={{ fontSize: '0.78rem', color: '#E2B655' }}>
                get_attachment_content · {attachmentId}
              </span>
              {doc && (
                <span className="badge" style={{ background: 'rgba(255,255,255,0.12)', color: '#EEF3EF' }}>
                  {doc.durationMs}ms
                </span>
              )}
            </div>
            <h3 style={{ marginTop: '0.35rem', fontSize: '1.15rem', color: '#fff' }}>
              {doc?.fileName || '첨부문서 불러오는 중...'}
            </h3>
            {doc?.itemInfo && (
              <p style={{ fontSize: '0.82rem', color: '#A9BDB2', marginTop: '0.2rem' }}>
                {doc.itemInfo}
                {doc.context ? ` · ${doc.context}` : ''}
              </p>
            )}
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="닫기"
            style={{ background: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
          >
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.75rem 1.4rem',
            borderBottom: '1px solid var(--line)',
            background: 'var(--surface-2)',
          }}
        >
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 360 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--muted)',
              }}
            />
            <input
              type="text"
              className="input"
              style={{ width: '100%', paddingLeft: 32, paddingBlock: '0.42rem' }}
              value={findTerm}
              onChange={(e) => setFindTerm(e.target.value)}
              placeholder="본문 내 단어 찾기 및 하이라이트..."
            />
          </div>
          {findTerm.trim() && (
            <span className="badge badge-gold num">
              일치 {highlightedNodes.count}건
            </span>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {doc && (
              <span className="badge num">
                표시 {fullText.length.toLocaleString()} / {doc.totalLength.toLocaleString()}자
              </span>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={handleCopy} disabled={!fullText}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? '복사됨' : '원문 복사'}</span>
            </button>
            {doc?.downloadUrl && (
              <a
                href={doc.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-pine btn-sm"
              >
                <Download size={14} />
                <span>학교알리미 원본</span>
              </a>
            )}
          </div>
        </div>

        <div className="modal-body">
          {loading && (
            <div className="loading-box">
              <span className="spinner" />
              <span>MCP 서버에서 추출 원문을 가져오는 중입니다...</span>
            </div>
          )}
          {error && <div className="error-box">{error}</div>}
          {!loading && !error && fullText && (
            <>
              <pre className="doc-pre">{highlightedNodes.nodes}</pre>
              {doc?.nextOffset !== null && doc?.nextOffset !== undefined && (
                <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="btn btn-pine"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                  >
                    {loadingMore
                      ? '추가 본문 불러오는 중...'
                      : `다음 본문 이어서 보기 (남은 ${(doc.totalLength - fullText.length).toLocaleString()}자)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
