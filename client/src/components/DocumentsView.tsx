import { useEffect, useState } from 'react';
import { BookOpen, FileText, FolderOpen, Search } from 'lucide-react';
import { api } from '../api';
import type { AttachmentListItem, SearchHit } from '../types';

interface Props {
  initialQuery?: string;
  onOpenAttachment: (id: string, highlight?: string) => void;
  onOpenDisclosure: (itemNo: string) => void;
}

const SAMPLE_SEARCHES = ['수행평가', '두발', '장학금', '향학당', '동아리', '교복', '인공지능', '독서'];

export function DocumentsView({
  initialQuery = '',
  onOpenAttachment,
  onOpenDisclosure,
}: Props) {
  const [subTab, setSubTab] = useState<'search' | 'archive'>(initialQuery ? 'search' : 'search');

  // Search state
  const [query, setQuery] = useState(initialQuery);
  const [searchYear, setSearchYear] = useState('');
  const [searchCat, setSearchCat] = useState('');
  const [includeAtt, setIncludeAtt] = useState(true);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searchMs, setSearchMs] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchedQuery, setSearchedQuery] = useState('');

  // Archive state
  const [attYear, setAttYear] = useState('2026');
  const [attItem, setAttItem] = useState('');
  const [attExt, setAttExt] = useState('');
  const [attKeyword, setAttKeyword] = useState('');
  const [attList, setAttList] = useState<AttachmentListItem[]>([]);
  const [attTotal, setAttTotal] = useState(0);
  const [attMs, setAttMs] = useState(0);
  const [attLoading, setAttLoading] = useState(false);

  const runSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchedQuery(trimmed);
    try {
      const res = await api.search({
        q: trimmed,
        year: searchYear || undefined,
        category: searchCat || undefined,
        includeAttachments: includeAtt,
        limit: 25,
      });
      setHits(res.hits);
      setSearchMs(res.durationMs);
    } catch {
      setHits([]);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      setSubTab('search');
      setQuery(initialQuery);
      runSearch(initialQuery);
    }
  }, [initialQuery]);

  useEffect(() => {
    let cancelled = false;
    setAttLoading(true);
    api
      .listAttachments({
        year: attYear || undefined,
        item: attItem || undefined,
        extension: attExt || undefined,
        keyword: attKeyword || undefined,
        limit: 250,
      })
      .then((res) => {
        if (cancelled) return;
        setAttList(res.items);
        setAttTotal(res.totalMatched);
        setAttMs(res.durationMs);
      })
      .finally(() => {
        if (!cancelled) setAttLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attYear, attItem, attExt, attKeyword]);

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Archive<small>full-text search &amp; 216 documents</small>
            </span>
            <h2>통합 전문 검색 및 공시 문서함</h2>
          </div>
          <p className="lead">
            47개 공시 표·본문과 HWP·HWPX·PDF·XLSX 첨부문서 216건의 추출 전문을{' '}
            <code className="mono">search_schoolinfo</code> 및{' '}
            <code className="mono">list_attachments</code> MCP 도구로 통합 탐색합니다.
          </p>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <div className="pill-tabs">
            <button
              type="button"
              className={`pill-tab${subTab === 'search' ? ' active' : ''}`}
              onClick={() => setSubTab('search')}
            >
              <Search size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              통합 전문 검색
            </button>
            <button
              type="button"
              className={`pill-tab${subTab === 'archive' ? ' active' : ''}`}
              onClick={() => setSubTab('archive')}
            >
              <FolderOpen size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              첨부파일 아카이브 ({attTotal}건)
            </button>
          </div>
        </div>

        {subTab === 'search' ? (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <form
              className="card"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(query);
              }}
              style={{ display: 'grid', gap: '0.85rem' }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
                <input
                  type="text"
                  className="input"
                  style={{ flex: '1 1 280px' }}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="키워드 입력 (복수 키워드 지원, 예: 수학 수행평가 비율, 두발 규정)"
                />
                <select className="select" value={searchYear} onChange={(e) => setSearchYear(e.target.value)}>
                  <option value="">전체 연도</option>
                  <option value="2026">2026년</option>
                  <option value="2025">2025년</option>
                  <option value="2024">2024년</option>
                </select>
                <select className="select" value={searchCat} onChange={(e) => setSearchCat(e.target.value)}>
                  <option value="">전체 분류</option>
                  <option value="교육활동">교육활동</option>
                  <option value="교육여건">교육여건</option>
                  <option value="학생현황">학생현황</option>
                  <option value="교원현황">교원현황</option>
                  <option value="예결산현황">예결산현황</option>
                  <option value="학업성취사항">학업성취사항</option>
                </select>
                <button type="submit" className="btn btn-pine">
                  <Search size={15} />
                  <span>검색</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>추천 키워드:</span>
                  {SAMPLE_SEARCHES.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      className="badge"
                      style={{ cursor: 'pointer', border: 0 }}
                      onClick={() => {
                        setQuery(kw);
                        runSearch(kw);
                      }}
                    >
                      #{kw}
                    </button>
                  ))}
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.83rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includeAtt}
                    onChange={(e) => setIncludeAtt(e.target.checked)}
                  />
                  <span>첨부문서(HWP/PDF/XLSX) 전문 포함</span>
                </label>
              </div>
            </form>

            {searching && (
              <div className="card loading-box">
                <span className="spinner" />
                <span>47개 공시항목과 216개 첨부문서 전문을 검색하는 중입니다...</span>
              </div>
            )}

            {!searching && searchedQuery && (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem' }}>
                  <span>
                    <strong>“{searchedQuery}”</strong> 검색 결과 <strong className="num">{hits.length}건</strong>
                  </span>
                  <span className="badge mono">MCP {searchMs}ms</span>
                </div>

                {hits.length === 0 ? (
                  <div className="card muted" style={{ textAlign: 'center', padding: '2.5rem' }}>
                    일치하는 검색 결과가 없습니다. 다른 키워드나 연도 필터를 시도해 보세요.
                  </div>
                ) : (
                  hits.map((h) => (
                    <article
                      key={`${h.rank}-${h.attachmentId ?? h.itemNo}`}
                      className="card card-hover"
                      style={{ padding: '1.15rem 1.3rem', display: 'grid', gap: '0.5rem' }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span className={`badge ${h.sourceType === 'attachment' ? 'badge-gold' : 'badge-pine'}`}>
                            {h.sourceType === 'attachment' ? (
                              <>
                                <FileText size={12} /> 첨부문서
                              </>
                            ) : (
                              <>
                                <BookOpen size={12} /> 공시항목
                              </>
                            )}
                          </span>
                          {h.itemNo && (
                            <span className="badge mono">{h.itemNo}</span>
                          )}
                          {h.roundLabel && (
                            <span className="muted" style={{ fontSize: '0.78rem' }}>
                              {h.categoryName ? `${h.categoryName} · ` : ''}{h.roundLabel}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          {h.sourceType === 'attachment' && h.attachmentId && (
                            <button
                              type="button"
                              className="btn btn-pine btn-sm"
                              onClick={() => onOpenAttachment(h.attachmentId!, searchedQuery)}
                            >
                              원문 열람
                            </button>
                          )}
                          {h.itemNo && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => onOpenDisclosure(h.itemNo!)}
                            >
                              공시 보기
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 style={{ fontSize: '1.05rem' }}>{h.title}</h3>
                      {h.snippet && (
                        <p className="muted" style={{ fontSize: '0.86rem', lineHeight: 1.6 }}>
                          {h.snippet}
                        </p>
                      )}
                    </article>
                  ))
                )}
              </div>
            )}

            {!searching && !searchedQuery && (
              <div className="card" style={{ textAlign: 'center', padding: '2.6rem 1.2rem' }}>
                <p className="eyebrow">Full-Text MCP Index</p>
                <h3 style={{ fontSize: '1.35rem', marginTop: '0.4rem' }}>
                  학칙부터 교과별 수행평가 비율까지 한 번에 검색하세요
                </h3>
                <p className="muted" style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                  위 검색창에 키워드를 입력하거나 추천 키워드를 눌러보세요.
                </p>
              </div>
            )}
          </div>
        ) : (
          /* Attachments Archive */
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 220px' }}
                value={attKeyword}
                onChange={(e) => setAttKeyword(e.target.value)}
                placeholder="파일명·과목 필터 (예: 수학, 학칙, 교육과정, 학교폭력)"
              />
              <select className="select" value={attYear} onChange={(e) => setAttYear(e.target.value)}>
                <option value="">전체 연도</option>
                <option value="2026">2026년</option>
                <option value="2025">2025년</option>
                <option value="2024">2024년</option>
              </select>
              <select className="select" value={attItem} onChange={(e) => setAttItem(e.target.value)}>
                <option value="">전체 공시항목</option>
                <option value="1-가">[1-가] 학교규칙·생활규정</option>
                <option value="2-가">[2-가] 학교교육과정</option>
                <option value="4-가">[4-가] 교과별 평가계획</option>
                <option value="11-가-1">[11-가-1] 학교폭력 예방</option>
                <option value="15-마">[15-마] 상담계획</option>
                <option value="15-차">[15-차] 학교평가</option>
              </select>
              <select className="select" value={attExt} onChange={(e) => setAttExt(e.target.value)}>
                <option value="">전체 형식</option>
                <option value="hwp">HWP</option>
                <option value="hwpx">HWPX</option>
                <option value="pdf">PDF</option>
                <option value="xlsx">XLSX</option>
                <option value="docx">DOCX</option>
              </select>
              <span className="badge mono" style={{ marginLeft: 'auto' }}>
                {attList.length} / {attTotal}건 · {attMs}ms
              </span>
            </div>

            {attLoading ? (
              <div className="card loading-box">
                <span className="spinner" />
                <span>첨부파일 목록을 조회하는 중입니다...</span>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>공시항목</th>
                      <th>연도/차수</th>
                      <th>파일명</th>
                      <th>크기</th>
                      <th>텍스트 추출</th>
                      <th>열람</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attList.map((a) => (
                      <tr key={a.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="badge mono">{a.itemNo}</span>{' '}
                          <span style={{ fontSize: '0.82rem' }}>{a.itemName}</span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }} className="muted">
                          {a.roundLabel}
                        </td>
                        <td>
                          <strong style={{ fontSize: '0.88rem' }}>{a.fileName}</strong>
                        </td>
                        <td className="num muted" style={{ whiteSpace: 'nowrap' }}>{a.sizeLabel}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`badge ${a.extractionLabel.includes('완료') ? 'badge-gold' : ''}`}>
                            {a.extractionLabel}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-pine btn-sm"
                            onClick={() => onOpenAttachment(a.id, attKeyword)}
                          >
                            원문 읽기
                          </button>
                        </td>
                      </tr>
                    ))}
                    {attList.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '2rem' }} className="muted">
                          조건에 맞는 첨부파일이 없습니다.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
