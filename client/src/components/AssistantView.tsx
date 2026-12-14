import { useEffect, useState } from 'react';
import {
  BookOpen,
  FileText,
  KeyRound,
  Send,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { api } from '../api';
import type { AssistantResponse } from '../types';
import { MarkdownView } from './MarkdownView';

interface Props {
  initialQuestion?: string;
  onConsumeInitialQuestion: () => void;
  onOpenDisclosure: (itemNo: string) => void;
  onOpenAttachment: (id: string) => void;
  onOpenTab: (tab: 'schedule' | 'meals') => void;
}

interface ChatTurn {
  id: string;
  question: string;
  response?: AssistantResponse;
  error?: string;
  loading?: boolean;
}

const EXAMPLE_QUESTIONS = [
  '원묵고등학교 종합 브리핑 작성해줘',
  '2026 수학 수행평가 비율 알려줘',
  '졸업생 진로 현황 3년 추이 비교해줘',
  '학생생활규정 두발 복장 규정 찾아줘',
  '2026년 중간고사 기말고사 학사일정',
  '돈까스 급식 나오는 날 알려줘',
];

export function AssistantView({
  initialQuestion,
  onConsumeInitialQuestion,
  onOpenDisclosure,
  onOpenAttachment,
  onOpenTab,
}: Props) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [subjectInput, setSubjectInput] = useState('수학');
  const [briefingYear, setBriefingYear] = useState('2026');
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('wonmook_gemini_key') || '');
  const [showKeyBox, setShowKeyBox] = useState(false);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const id = `q-${Date.now()}`;
    setTurns((prev) => [...prev, { id, question: trimmed, loading: true }]);
    setInput('');

    try {
      const res = await api.askAssistant(trimmed, geminiKey || undefined);
      setTurns((prev) =>
        prev.map((t) => (t.id === id ? { ...t, loading: false, response: res } : t)),
      );
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, loading: false, error: err instanceof Error ? err.message : String(err) }
            : t,
        ),
      );
    }
  };

  useEffect(() => {
    if (initialQuestion) {
      submitQuestion(initialQuestion);
      onConsumeInitialQuestion();
    }
  }, [initialQuestion]);

  const handleSaveKey = (val: string) => {
    setGeminiKey(val);
    if (val.trim()) localStorage.setItem('wonmook_gemini_key', val.trim());
    else localStorage.removeItem('wonmook_gemini_key');
  };

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Assistant<small>natural language → MCP tools</small>
            </span>
            <h2>원묵고 MCP 스마트 어시스턴트</h2>
          </div>
          <p className="lead">
            자연어로 질문하면 11개 MCP 도구를 자동 호출해 실제 공시 수치와 첨부문서 원문을 근거로 답변합니다.
          </p>
        </div>

        <div className="split-sidebar">
          {/* Left: Official MCP Prompts & Mode Settings */}
          <aside style={{ display: 'grid', gap: '1rem' }}>
            <div className="card">
              <span className="eyebrow">MCP Prompts</span>
              <h3 style={{ fontSize: '1.1rem', marginTop: '0.2rem', marginBottom: '0.85rem' }}>
                원클릭 분석 프롬프트
              </h3>

              <div style={{ display: 'grid', gap: '0.85rem' }}>
                <div style={{ padding: '0.85rem', borderRadius: 14, background: 'var(--bg)', border: '1px solid var(--line)' }}>
                  <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--gold)', fontWeight: 700 }}>
                    school_profile_briefing
                  </div>
                  <strong style={{ display: 'block', fontSize: '0.9rem', marginTop: '0.18rem' }}>
                    학교 현황 종합 브리핑
                  </strong>
                  <p className="muted" style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>
                    기본정보·학생수·졸업생 진로 지표를 일괄 호출합니다.
                  </p>
                  <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.6rem' }}>
                    <select
                      className="select"
                      style={{ paddingBlock: '0.35rem', fontSize: '0.82rem' }}
                      value={briefingYear}
                      onChange={(e) => setBriefingYear(e.target.value)}
                    >
                      <option value="2026">2026년</option>
                      <option value="2025">2025년</option>
                      <option value="2024">2024년</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-pine btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => submitQuestion(`원묵고등학교 ${briefingYear}년 종합 브리핑 작성해줘`)}
                    >
                      실행
                    </button>
                  </div>
                </div>

                <div style={{ padding: '0.85rem', borderRadius: 14, background: 'var(--bg)', border: '1px solid var(--line)' }}>
                  <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--gold)', fontWeight: 700 }}>
                    analyze_subject_evaluation
                  </div>
                  <strong style={{ display: 'block', fontSize: '0.9rem', marginTop: '0.18rem' }}>
                    교과별 평가계획 분석
                  </strong>
                  <p className="muted" style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>
                    4-가 공시 첨부파일에서 지필·수행평가 비율 원문을 조회합니다.
                  </p>
                  <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.6rem' }}>
                    <input
                      type="text"
                      className="input"
                      style={{ flex: 1, minWidth: 0, paddingBlock: '0.35rem', fontSize: '0.82rem' }}
                      value={subjectInput}
                      onChange={(e) => setSubjectInput(e.target.value)}
                      placeholder="과목명 (수학, 영어...)"
                    />
                    <button
                      type="button"
                      className="btn btn-pine btn-sm"
                      onClick={() =>
                        submitQuestion(`2026학년도 ${subjectInput || '수학'} 수행평가 지필평가 평가계획 알려줘`)
                      }
                    >
                      분석
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span className="eyebrow">Engine Mode</span>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', marginTop: '0.15rem' }}>
                    {geminiKey ? 'Gemini LLM + MCP 도구' : '내장 MCP 스마트 라우터'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowKeyBox((v) => !v)}
                >
                  <KeyRound size={13} />
                  <span>API 키</span>
                </button>
              </div>
              <p className="muted" style={{ fontSize: '0.8rem', marginTop: '0.45rem' }}>
                API 키 없이도 즉시 동작합니다. Gemini API 키를 입력하면 AI가 스스로 여러 MCP 도구를 조합해 심층 답변을 생성합니다.
              </p>
              {showKeyBox && (
                <div style={{ marginTop: '0.7rem', display: 'grid', gap: '0.4rem' }}>
                  <input
                    type="password"
                    className="input"
                    value={geminiKey}
                    onChange={(e) => handleSaveKey(e.target.value)}
                    placeholder="선택: Gemini API Key 입력 (브라우저에만 저장)"
                    style={{ fontSize: '0.82rem' }}
                  />
                  {geminiKey && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleSaveKey('')}
                    >
                      API 키 지우기 (기본 모드 전환)
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>

          {/* Right: Chat & Results Stream */}
          <div style={{ minWidth: 0, display: 'grid', gap: '1rem' }}>
            <form
              className="card"
              onSubmit={(e) => {
                e.preventDefault();
                submitQuestion(input);
              }}
              style={{ display: 'grid', gap: '0.75rem' }}
            >
              <div style={{ display: 'flex', gap: '0.55rem' }}>
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="원묵고등학교에 대해 무엇이든 물어보세요 (예: 2026 수학 수행평가 비율, 두발 규정, 5월 급식...)"
                />
                <button type="submit" className="btn btn-pine">
                  <Send size={15} />
                  <span>질문하기</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {EXAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="badge"
                    style={{ cursor: 'pointer', border: 0 }}
                    onClick={() => submitQuestion(q)}
                  >
                    <Sparkles size={11} style={{ color: 'var(--gold)' }} />
                    {q}
                  </button>
                ))}
              </div>
            </form>

            {turns.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
                <Sparkles size={28} style={{ color: 'var(--gold)', marginInline: 'auto', marginBottom: '0.6rem' }} />
                <h3 style={{ fontSize: '1.3rem' }}>원묵고등학교 학교알리미 MCP에 질문해 보세요</h3>
                <p className="muted" style={{ marginTop: '0.5rem', fontSize: '0.9rem', maxWidth: '48ch', marginInline: 'auto' }}>
                  공시항목 수치 비교, 216개 첨부문서(HWP/PDF) 규정 검색, 학사일정, 급식 식단까지
                  실제 MCP 도구 호출 결과와 함께 확인하실 수 있습니다.
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '1rem' }}>
                {[...turns].reverse().map((turn) => (
                  <article key={turn.id} className="card" style={{ display: 'grid', gap: '0.9rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', borderBottom: '1px solid var(--line)', paddingBottom: '0.7rem' }}>
                      <h3 style={{ fontSize: '1.1rem', color: 'var(--accent-ink)' }}>
                        Q. {turn.question}
                      </h3>
                      {turn.response && (
                        <span className="badge badge-gold">
                          {turn.response.mode === 'gemini-mcp' ? 'Gemini + MCP' : 'MCP 라우터'}
                        </span>
                      )}
                    </div>

                    {turn.loading && (
                      <div className="loading-box" style={{ padding: '1.2rem' }}>
                        <span className="spinner" />
                        <span>원묵고 MCP 서버 도구를 호출하고 있습니다...</span>
                      </div>
                    )}

                    {turn.error && <div className="error-box">{turn.error}</div>}

                    {turn.response && (
                      <>
                        {/* MCP Tool Trace Badges */}
                        {turn.response.traces.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                            <span className="muted" style={{ fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Wrench size={12} /> 호출된 MCP 도구:
                            </span>
                            {turn.response.traces.map((tr, i) => (
                              <span
                                key={i}
                                className="badge mono"
                                title={JSON.stringify(tr.args)}
                                style={{ fontSize: '0.74rem' }}
                              >
                                {tr.tool} ({tr.durationMs}ms)
                              </span>
                            ))}
                          </div>
                        )}

                        <MarkdownView markdown={turn.response.answer} />

                        {/* Actionable References */}
                        {turn.response.references.length > 0 && (
                          <div style={{ paddingTop: '0.8rem', borderTop: '1px dashed var(--line)', display: 'grid', gap: '0.5rem' }}>
                            <span className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                              관련 공시 · 문서 바로 열기
                            </span>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                              {turn.response.references.map((ref, idx) => (
                                <button
                                  key={`${ref.type}-${ref.id}-${idx}`}
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => {
                                    if (ref.type === 'attachment') onOpenAttachment(ref.id);
                                    else if (ref.type === 'disclosure') onOpenDisclosure(ref.id);
                                    else if (ref.type === 'schedule') onOpenTab('schedule');
                                    else if (ref.type === 'meal') onOpenTab('meals');
                                  }}
                                >
                                  {ref.type === 'attachment' ? <FileText size={13} /> : <BookOpen size={13} />}
                                  <span>{ref.label}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
