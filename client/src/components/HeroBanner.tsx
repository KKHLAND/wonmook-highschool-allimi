import { useEffect, useState } from 'react';
import { Search, Sparkles } from 'lucide-react';
import type { McpStatus, SchoolOverviewData } from '../types';

interface Props {
  overview: SchoolOverviewData | null;
  mcpStatus: McpStatus | null;
  onQuickSearch: (query: string) => void;
  onAskAssistant: (question: string) => void;
}

const SLIDES = [
  { src: '/img/hero-building.jpg', cap: '푸른 숲과 함께하는 원묵고등학교 전경', pos: 'center 68%' },
  { src: '/img/hero-garden-parasol.jpg', cap: '초록 그늘과 쉼이 있는 원묵 정원', pos: 'center 62%' },
  { src: '/img/hyanghak-study.jpg', cap: '향학당 자기주도학습 공간', pos: 'center 56%' },
  { src: '/img/reading.jpg', cap: '도서관 모둠 독서', pos: 'center 52%' },
];

const QUICK_PROMPTS = [
  '2026 수학 수행평가 비율',
  '졸업생 진로 현황 3년 추이',
  '학생생활규정 두발·복장',
  '2026년 5월 학사일정',
  '돈까스 급식 나오는 날',
];

export function HeroBanner({
  overview,
  mcpStatus,
  onQuickSearch,
  onAskAssistant,
}: Props) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onQuickSearch(query.trim());
  };

  const studentMatch = overview?.basicInfo.studentCountSummary?.match(/(\d+)명/);
  const studentNum = studentMatch ? studentMatch[1] : '638';

  return (
    <div className="landing">
      <section className="hero" aria-label="원묵고등학교 학교알리미 MCP 소개">
        <div className="hero-slides">
          {SLIDES.map((s, idx) => (
            <div key={s.src} className={`hero-slide${idx === slideIdx ? ' on' : ''}`}>
              <img src={s.src} alt={s.cap} style={{ objectPosition: s.pos }} />
            </div>
          ))}
        </div>

        <div className="wrap hero-inner">
          <p className="hero-eyebrow">
            Wonmook High School · Schoolinfo MCP Server (B100005364)
          </p>
          <h1>
            데이터로 만나는 원묵,<br />
            <em>학교알리미 MCP</em> 통합 포털
          </h1>
          <p className="hero-sub">
            <b>47개 공시항목 · 216건 추출 원문 · 학사일정 · 급식 식단.</b>{' '}
            원묵고등학교 MCP 서버(`wonmook-highschool`)와 실시간 프로토콜로 연결해
            학칙·평가계획·예결산·진로 추이를 한곳에서 탐색합니다.
          </p>

          <form className="hero-search-form" onSubmit={handleSubmit}>
            <Search size={19} className="hero-search-icon" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="공시 표·HWP/PDF 원문 통합 검색 (예: 수학 수행평가, 두발 규정, 장학금)"
              aria-label="원묵고등학교 공시 및 첨부문서 통합 검색"
            />
            <button type="submit" className="btn btn-pine btn-sm">
              통합 검색
            </button>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() => onAskAssistant(query.trim() || '원묵고등학교 종합 브리핑 작성해줘')}
            >
              <Sparkles size={14} />
              <span>AI 질의</span>
            </button>
          </form>

          <div className="hero-chips">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="hero-chip"
                onClick={() => onAskAssistant(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="hero-foot">
            <div className="hero-stat">
              <strong className="num">
                {studentNum}
                <small>명</small>
              </strong>
              <span>재학생 · 공립 남녀공학</span>
            </div>
            <div className="hero-stat">
              <strong className="num">
                {overview?.stats.totalItems ?? 47}
                <small>항목</small>
              </strong>
              <span>6개 분류 · {overview?.stats.totalRoundsCollected ?? 151}건 공시</span>
            </div>
            <div className="hero-stat">
              <strong className="num">
                {overview?.stats.extractedAttachments ?? 216}
                <small>문서</small>
              </strong>
              <span>HWP·HWPX·PDF·XLSX 원문 색인</span>
            </div>
            <div className="hero-stat">
              <strong className="num">
                {mcpStatus?.counts.tools ?? 11}
                <small>Tools</small>
              </strong>
              <span>실시간 Stdio MCP 연결</span>
            </div>

            <div className="hero-dots">
              <div className="dots-row" role="tablist" aria-label="배경 사진 선택">
                {SLIDES.map((s, idx) => (
                  <button
                    key={s.src}
                    type="button"
                    className={idx === slideIdx ? 'on' : ''}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={s.cap}
                  />
                ))}
              </div>
              <span className="hero-cap">{SLIDES[slideIdx].cap}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          <span>
            <em className="latin">Choose your tomorrow</em>
            <i />
            교육활동 · 교육여건 · 학생현황
            <i />
            <em className="latin">Create your tomorrow</em>
            <i />
            교원현황 · 예결산현황 · 학업성취사항
            <i />
            <em className="latin">Lead your tomorrow</em>
            <i />
            Model Context Protocol · wonmook-highschool
            <i />
          </span>
          <span>
            <em className="latin">Choose your tomorrow</em>
            <i />
            교육활동 · 교육여건 · 학생현황
            <i />
            <em className="latin">Create your tomorrow</em>
            <i />
            교원현황 · 예결산현황 · 학업성취사항
            <i />
            <em className="latin">Lead your tomorrow</em>
            <i />
            Model Context Protocol · wonmook-highschool
            <i />
          </span>
        </div>
      </div>
    </div>
  );
}
