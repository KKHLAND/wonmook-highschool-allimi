import { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  GitCompare,
  Radio,
  Search,
} from 'lucide-react';
import { api } from '../api';
import type {
  CatalogItem,
  DisclosureItemResponse,
  DisclosureRoundData,
} from '../types';
import { MarkdownView } from './MarkdownView';

interface Props {
  catalog: CatalogItem[];
  initialCategory?: string;
  initialItemNo?: string;
  initialCompare?: boolean;
  onOpenAttachment: (id: string) => void;
}

const CATEGORIES = ['전체', '교육활동', '교육여건', '학생현황', '교원현황', '예결산현황', '학업성취사항'];

export function DisclosuresView({
  catalog,
  initialCategory = '전체',
  initialItemNo,
  initialCompare = false,
  onOpenAttachment,
}: Props) {
  const [category, setCategory] = useState(initialCategory);
  const [filterText, setFilterText] = useState('');
  const [selectedItemNo, setSelectedItemNo] = useState<string>(initialItemNo || '3-가-3');
  const [selectedYear, setSelectedYear] = useState<string>('latest');
  const [compareMode, setCompareMode] = useState(initialCompare);
  const [liveMode, setLiveMode] = useState(false);

  const [detail, setDetail] = useState<DisclosureItemResponse | null>(null);
  const [liveRound, setLiveRound] = useState<DisclosureRoundData | null>(null);
  const [compareMd, setCompareMd] = useState<string>('');
  const [durationMs, setDurationMs] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCategory) setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (initialItemNo) {
      setSelectedItemNo(initialItemNo);
      setSelectedYear('latest');
      setCompareMode(Boolean(initialCompare));
      setLiveMode(false);
    }
  }, [initialItemNo, initialCompare]);

  const filteredCatalog = useMemo(() => {
    return catalog.filter((item) => {
      if (category !== '전체' && item.categoryName !== category) return false;
      if (filterText.trim()) {
        const kw = filterText.trim().toLowerCase();
        return (
          item.gsHangmokNo.toLowerCase().includes(kw) ||
          item.gsHangmokNm.toLowerCase().includes(kw) ||
          item.gsHangmokCd.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [catalog, category, filterText]);

  useEffect(() => {
    if (!selectedItemNo) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLiveRound(null);

    const run = async () => {
      if (compareMode) {
        const res = await api.compareDisclosure(selectedItemNo);
        if (cancelled) return;
        setDetail(res.data);
        setCompareMd(res.markdown);
        setDurationMs(res.durationMs);
      } else if (liveMode) {
        const yearParam = selectedYear === 'latest' || selectedYear === 'all' ? '2026' : selectedYear;
        const res = await api.getDisclosure(selectedItemNo, { year: yearParam, live: true });
        if (cancelled) return;
        setLiveRound(res.data as DisclosureRoundData);
        setDurationMs(res.durationMs);
      } else {
        const res = await api.getDisclosure(selectedItemNo, {
          year: selectedYear === 'latest' || selectedYear === 'all' ? undefined : selectedYear,
          allRounds: selectedYear === 'all',
        });
        if (cancelled) return;
        setDetail(res.data as DisclosureItemResponse);
        setDurationMs(res.durationMs);
      }
    };

    run()
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedItemNo, selectedYear, compareMode, liveMode]);

  const roundsToDisplay: DisclosureRoundData[] = liveMode
    ? liveRound
      ? [liveRound]
      : []
    : detail?.rounds ?? [];

  const availableYears = useMemo(() => {
    if (!detail?.availableRounds) return [];
    return [...new Set(detail.availableRounds.map((r) => r.year))];
  }, [detail]);

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Disclosures<small>6 categories · 47 items</small>
            </span>
            <h2>학교알리미 공시자료 탐색기</h2>
          </div>
          <p className="lead">
            <code className="mono">get_disclosure_item</code>과{' '}
            <code className="mono">compare_disclosure_years</code> MCP 도구로 2024~2026년 전체 공시 표·주석·첨부파일을 조회합니다.
          </p>
        </div>

        {/* Category Filter Bar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div className="pill-tabs" role="tablist" aria-label="공시 분류 필터">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={category === c}
                className={`pill-tab${category === c ? ' active' : ''}`}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="split-sidebar">
          {/* Left Catalog List */}
          <aside className="card" style={{ padding: '1rem', position: 'sticky', top: 84 }}>
            <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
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
                style={{ width: '100%', paddingLeft: 32, paddingBlock: '0.48rem' }}
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="항목번호 또는 이름 검색 (예: 3-가-3, 교원)"
              />
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
              <span>공시항목 목록</span>
              <span className="num">{filteredCatalog.length}개</span>
            </div>

            <div style={{ maxHeight: '66vh', overflowY: 'auto', display: 'grid', gap: '0.35rem', paddingRight: 2 }}>
              {filteredCatalog.map((item) => {
                const active = item.gsHangmokNo === selectedItemNo || item.gsHangmokCd === selectedItemNo;
                return (
                  <button
                    key={item.gsHangmokCd}
                    type="button"
                    onClick={() => {
                      setSelectedItemNo(item.gsHangmokNo);
                      setSelectedYear('latest');
                      setLiveMode(false);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '0.68rem 0.78rem',
                      borderRadius: 12,
                      border: active ? '1px solid var(--pine)' : '1px solid transparent',
                      background: active ? 'var(--pine)' : 'var(--bg)',
                      color: active ? '#fff' : 'var(--ink)',
                      cursor: 'pointer',
                      transition: 'background 0.15s',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          color: active ? '#E2B655' : 'var(--gold)',
                        }}
                      >
                        {item.gsHangmokNo}
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          opacity: active ? 0.85 : 0.7,
                        }}
                      >
                        {item.categoryName}
                        {item.attachmentCount > 0 ? ` · 첨부 ${item.attachmentCount}` : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, marginTop: '0.2rem', lineHeight: 1.35 }}>
                      {item.gsHangmokNm}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Detail Panel */}
          <div style={{ minWidth: 0, display: 'grid', gap: '1rem' }}>
            <div className="card">
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.85rem', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="badge badge-pine mono">
                      {detail?.item.gsHangmokNo ?? selectedItemNo}
                    </span>
                    {detail?.item.categoryName && (
                      <span className="badge badge-gold">{detail.item.categoryName}</span>
                    )}
                    {durationMs > 0 && (
                      <span className="badge mono">MCP {durationMs}ms</span>
                    )}
                    {liveMode && <span className="badge badge-red">실시간 조회</span>}
                  </div>
                  <h3 style={{ fontSize: '1.5rem', marginTop: '0.45rem' }}>
                    {detail?.item.gsHangmokNm ?? '공시항목 불러오는 중...'}
                  </h3>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${compareMode ? 'btn-pine' : 'btn-outline'}`}
                    onClick={() => {
                      setCompareMode((v) => !v);
                      setLiveMode(false);
                    }}
                  >
                    <GitCompare size={14} />
                    <span>3개년 비교</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${liveMode ? 'btn-gold' : 'btn-outline'}`}
                    onClick={() => {
                      setLiveMode((v) => !v);
                      setCompareMode(false);
                    }}
                    title="로컬 스냅샷 대신 schoolinfo.go.kr에서 live=true로 실시간 조회"
                  >
                    <Radio size={14} />
                    <span>실시간 조회</span>
                  </button>
                </div>
              </div>

              {/* Year selector pills */}
              {!compareMode && availableYears.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
                  <button
                    type="button"
                    className={`pill-tab${selectedYear === 'latest' ? ' active' : ''}`}
                    onClick={() => setSelectedYear('latest')}
                  >
                    최신 차수
                  </button>
                  {availableYears.map((y) => (
                    <button
                      key={y}
                      type="button"
                      className={`pill-tab${selectedYear === y ? ' active' : ''}`}
                      onClick={() => setSelectedYear(y)}
                    >
                      {y}년
                    </button>
                  ))}
                  {!liveMode && (
                    <button
                      type="button"
                      className={`pill-tab${selectedYear === 'all' ? ' active' : ''}`}
                      onClick={() => setSelectedYear('all')}
                    >
                      전체 차수 ({detail?.availableRounds.length})
                    </button>
                  )}
                </div>
              )}
            </div>

            {loading && (
              <div className="card loading-box">
                <span className="spinner" />
                <span>
                  {liveMode
                    ? '학교알리미(schoolinfo.go.kr)에서 실시간 데이터를 가져오는 중입니다...'
                    : 'MCP 서버에서 공시 데이터를 불러오는 중입니다...'}
                </span>
              </div>
            )}

            {error && <div className="error-box">{error}</div>}

            {!loading && !error && compareMode && (
              <div className="card">
                <div style={{ marginBottom: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="eyebrow">Multi-Year Comparison · compare_disclosure_years</span>
                  <span className="badge badge-gold">2024 ~ 2026</span>
                </div>
                <MarkdownView markdown={compareMd} />
              </div>
            )}

            {!loading &&
              !error &&
              !compareMode &&
              roundsToDisplay.map((round) => (
                <article key={round.roundKey + round.label} className="card" style={{ display: 'grid', gap: '1.1rem' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', borderBottom: '1px solid var(--line)', paddingBottom: '0.75rem' }}>
                    <div>
                      <strong style={{ fontSize: '1.05rem', color: 'var(--accent-ink)' }}>
                        {round.label}
                      </strong>
                      {round.noticeText && (
                        <p className="muted" style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                          {round.noticeText}
                        </p>
                      )}
                    </div>
                    {round.sourceUrl && (
                      <a
                        href={round.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-outline btn-sm"
                      >
                        <span>원본 페이지</span>
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>

                  {/* Disclosure Meta */}
                  {Object.keys(round.disclosureMeta ?? {}).length > 0 && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '0.55rem',
                        background: 'var(--bg)',
                        padding: '0.85rem',
                        borderRadius: 12,
                        border: '1px solid var(--line)',
                        fontSize: '0.83rem',
                      }}
                    >
                      {Object.entries(round.disclosureMeta).map(([k, v]) => (
                        <div key={k}>
                          <div className="muted" style={{ fontSize: '0.74rem', fontWeight: 600 }}>{k}</div>
                          <div>{v}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Structured Tables */}
                  {round.tables && round.tables.length > 0 ? (
                    round.tables.map((tbl, tIdx) => (
                      <div key={tIdx} style={{ display: 'grid', gap: '0.45rem' }}>
                        {(tbl.title || tbl.caption) && (
                          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--accent-ink)' }}>
                            {tbl.title || tbl.caption}
                          </div>
                        )}
                        <div className="table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                {tbl.headers.map((h, hIdx) => (
                                  <th key={hIdx}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {tbl.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="num">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))
                  ) : (
                    <MarkdownView markdown={round.markdown} />
                  )}

                  {/* Text Sections */}
                  {round.textSections && round.textSections.length > 0 && round.tables.length > 0 && (
                    <div style={{ display: 'grid', gap: '0.45rem', fontSize: '0.88rem', color: 'var(--muted)' }}>
                      {round.textSections.map((txt, idx) => (
                        <p key={idx}>{txt}</p>
                      ))}
                    </div>
                  )}

                  {/* Attachments */}
                  {round.attachments && round.attachments.length > 0 && (
                    <div style={{ paddingTop: '0.8rem', borderTop: '1px dashed var(--line)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                        <strong style={{ fontSize: '0.95rem', color: 'var(--accent-ink)' }}>
                          공시 첨부문서 ({round.attachments.length}건)
                        </strong>
                        <span className="muted" style={{ fontSize: '0.78rem' }}>
                          클릭하면 MCP로 추출된 HWP/PDF/XLSX 전문을 바로 열람합니다
                        </span>
                      </div>
                      <div className="grid-2" style={{ gap: '0.6rem' }}>
                        {round.attachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => onOpenAttachment(att.id)}
                            style={{
                              textAlign: 'left',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: '0.65rem',
                              padding: '0.75rem 0.9rem',
                              borderRadius: 12,
                              border: '1px solid var(--line)',
                              background: 'var(--bg)',
                              cursor: 'pointer',
                            }}
                          >
                            <FileText size={18} style={{ color: 'var(--gold)', flex: 'none', marginTop: 2 }} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--ink)', wordBreak: 'break-all' }}>
                                {att.fileName}
                              </div>
                              <div className="muted" style={{ fontSize: '0.76rem', marginTop: '0.18rem' }}>
                                {att.context ? `${att.context} · ` : ''}
                                {att.textLength ? `추출 ${att.textLength.toLocaleString()}자` : att.extension}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Footnotes */}
                  {round.footnotes && round.footnotes.length > 0 && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--muted)', background: 'var(--surface-2)', padding: '0.7rem 0.9rem', borderRadius: 10 }}>
                      {round.footnotes.map((fn, idx) => (
                        <p key={idx}>{fn}</p>
                      ))}
                    </div>
                  )}
                </article>
              ))}
          </div>
        </div>
      </div>
    </section>
  );
}
