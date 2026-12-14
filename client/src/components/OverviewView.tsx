import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FileText,
  GraduationCap,
  Landmark,
  LineChart,
  Users,
} from 'lucide-react';
import type { CatalogItem, SchoolOverviewData } from '../types';

interface Props {
  overview: SchoolOverviewData | null;
  catalog: CatalogItem[];
  onOpenDisclosure: (itemNo: string, compare?: boolean) => void;
  onOpenCategory: (categoryName: string) => void;
  onOpenTab: (tab: 'documents' | 'schedule' | 'meals' | 'assistant' | 'mcp') => void;
}

const CATEGORY_META: Record<
  string,
  { icon: typeof BookOpen; desc: string; accent: string }
> = {
  교육활동: {
    icon: BookOpen,
    desc: '학칙·교육과정·수업시수·동아리·방과후학교',
    accent: 'var(--pine)',
  },
  교육여건: {
    icon: Building2,
    desc: '시설·급식·보건안전·도서관·학교폭력·교복',
    accent: 'var(--pine-2)',
  },
  학생현황: {
    icon: Users,
    desc: '학년별 학생수·전출입·입학·졸업생 진로·장학금',
    accent: 'var(--gold)',
  },
  교원현황: {
    icon: GraduationCap,
    desc: '직위별·자격종별·표시과목별 교원 현황',
    accent: 'var(--pine)',
  },
  예결산현황: {
    icon: Landmark,
    desc: '학교회계 세입·세출 예결산서 및 발전기금',
    accent: 'var(--gold)',
  },
  학업성취사항: {
    icon: LineChart,
    desc: '교과별 교수·학습 평가계획 및 학업성취도',
    accent: 'var(--red)',
  },
};

const FEATURED_ITEMS = [
  { no: '3-가-3', label: '학년별·학급별 학생수', tag: '학생현황', compare: true },
  { no: '13-다', label: '졸업생의 진로 현황', tag: '3개년 추이', compare: true },
  { no: '4-가', label: '교과별 교수·학습 및 평가계획', tag: '첨부문서 다수', compare: false },
  { no: '7-가', label: '학교회계 예·결산서', tag: '세입·세출', compare: false },
  { no: '1-가', label: '학교규칙 및 학생생활규정', tag: 'HWP/HWPX 원문', compare: false },
  { no: '4-나', label: '교과별 학업성취 사항', tag: '성취도 분석', compare: true },
];

export function OverviewView({
  overview,
  catalog,
  onOpenDisclosure,
  onOpenCategory,
  onOpenTab,
}: Props) {
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  if (!overview) {
    return (
      <div className="loading-box">
        <span className="spinner" />
        <span>원묵고등학교 MCP 서버에서 학교 현황을 불러오는 중입니다...</span>
      </div>
    );
  }

  const b = overview.basicInfo;
  const studentTotal = b.studentCountSummary?.match(/(\d+)명/)?.[1] ?? '638';
  const maleNum = Number(b.studentCountSummary?.match(/남\s*(\d+)명/)?.[1] ?? 341);
  const femaleNum = Number(b.studentCountSummary?.match(/여\s*(\d+)명/)?.[1] ?? 297);
  const malePct = maleNum + femaleNum > 0 ? (maleNum / (maleNum + femaleNum)) * 100 : 50;

  const teacherTotal = b.teacherCountSummary?.match(/(\d+)명/)?.[1] ?? '69';
  const studentKeyCard = overview.keyInfoCards.find((c) => c.title.includes('학생 현황'));
  const libCard = overview.keyInfoCards.find((c) => c.title.includes('도서관'));
  const afterCard = overview.keyInfoCards.find((c) => c.title.includes('방과후'));

  const categoryGroups = Array.from(
    catalog.reduce((acc, item) => {
      const list = acc.get(item.categoryName) ?? [];
      list.push(item);
      acc.set(item.categoryName, list);
      return acc;
    }, new Map<string, CatalogItem[]>()),
  );

  const handleCopy = async (val?: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedPhone(val);
      setTimeout(() => setCopiedPhone(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Overview<small>schoolinfo snapshot</small>
            </span>
            <h2>숫자와 공시로 보는 원묵고등학교</h2>
          </div>
          <p className="lead">
            MCP 도구 <code className="mono">get_school_overview</code>와{' '}
            <code className="mono">list_disclosure_categories</code>로 실시간 수집된 학교 기본정보 및
            핵심 지표입니다.
          </p>
        </div>

        {/* 4-column stat strip */}
        <div className="stat-strip">
          <div className="stat-cell">
            <strong className="num">
              {studentTotal}
              <small>명</small>
            </strong>
            <span>전체 학생 · 남 {maleNum} / 여 {femaleNum}</span>
          </div>
          <div className="stat-cell">
            <strong className="num">
              {teacherTotal}
              <small>명</small>
            </strong>
            <span>{b.teacherCountSummary ?? '전체 교원'}</span>
          </div>
          <div className="stat-cell">
            <strong className="num">
              {studentKeyCard?.metrics['학급당학생수'] ?? '26.6'}
              <small>명</small>
            </strong>
            <span>
              학급당 학생수 · 교원 1인당{' '}
              {studentKeyCard?.metrics['교원1인당 학생수'] ?? '11.6'}명
            </span>
          </div>
          <div className="stat-cell">
            <strong className="num">
              {libCard?.metrics['장서수'] ?? '39.0'}
              <small>권</small>
            </strong>
            <span>
              1인당 도서관 장서수 · 대출{' '}
              {libCard?.metrics['대출자료수'] ?? '5.8'}권
            </span>
          </div>
        </div>

        {/* Identity + Key Indicators */}
        <div className="grid-2" style={{ marginBottom: '2rem' }}>
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.1rem' }}>
              <img
                src="/img/logo-round.png"
                alt="원묵고등학교 교표"
                style={{ width: 64, height: 64, flex: 'none' }}
              />
              <div>
                <span className="eyebrow">School Profile · {b.hgCd}</span>
                <h3 style={{ fontSize: '1.45rem', marginTop: '0.15rem' }}>{b.schoolName}</h3>
                <p className="muted" style={{ fontSize: '0.84rem' }}>
                  {b.educationOffice} · {b.establishmentType} · {b.establishmentForm} · {b.schoolCharacteristic}
                </p>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '0.75rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', borderBottom: '1px solid var(--line)', paddingBottom: '0.6rem' }}>
                <span className="muted" style={{ fontWeight: 600 }}>설립일자</span>
                <span className="num">{b.foundedDate}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', borderBottom: '1px solid var(--line)', paddingBottom: '0.6rem' }}>
                <span className="muted" style={{ fontWeight: 600 }}>주소</span>
                <span style={{ textAlign: 'right' }}>{b.address}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', borderBottom: '1px solid var(--line)', paddingBottom: '0.6rem' }}>
                <span className="muted" style={{ fontWeight: 600 }}>교무실 / 행정실</span>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {[
                    { label: '교무실', num: b.teachersOfficePhone },
                    { label: '행정실', num: b.adminOfficePhone },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleCopy(p.num)}
                      style={{ paddingBlock: '0.28rem', fontSize: '0.78rem' }}
                    >
                      <span>{p.label} {p.num}</span>
                      {copiedPhone === p.num ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <span className="muted" style={{ fontWeight: 600 }}>외부 링크</span>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {b.homepage && (
                    <a
                      href={b.homepage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm"
                    >
                      <span>학교 홈페이지</span>
                      <ExternalLink size={13} />
                    </a>
                  )}
                  <a
                    href={b.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-pine btn-sm"
                  >
                    <span>학교알리미 원문</span>
                    <ExternalLink size={13} />
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: Gender ratio + Afterschool + Nearby + Quick Links */}
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.65rem' }}>
                <h3 style={{ fontSize: '1.1rem' }}>성별 학생 분포 및 주요 지표</h3>
                <span className="badge badge-gold">공시 {overview.availableYears.join('·')}</span>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.35rem' }}>
                  <span>
                    <strong style={{ color: 'var(--accent-ink)' }}>남학생 {maleNum}명</strong> ({malePct.toFixed(1)}%)
                  </span>
                  <span>
                    <strong style={{ color: 'var(--gold)' }}>여학생 {femaleNum}명</strong> ({(100 - malePct).toFixed(1)}%)
                  </span>
                </div>
                <div className="ratio-bar">
                  <span className="ratio-m" style={{ width: `${malePct}%` }} />
                  <span className="ratio-f" style={{ width: `${100 - malePct}%` }} />
                </div>
              </div>

              <div className="grid-2" style={{ gap: '0.75rem' }}>
                <div style={{ background: 'var(--surface-2)', borderRadius: 12, padding: '0.8rem 0.95rem' }}>
                  <div className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>방과후학교 운영</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600, marginTop: '0.25rem' }}>
                    {afterCard?.summaryText ?? '교과·특기적성 프로그램 운영'}
                  </div>
                </div>
                <div style={{ background: 'var(--surface-2)', borderRadius: 12, padding: '0.8rem 0.95rem' }}>
                  <div className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>주변 고등학교</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.3rem' }}>
                    {overview.nearbySchools.map((s) => (
                      <span key={s.name} className="badge" style={{ background: 'var(--surface)' }}>
                        {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="card card-dark">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <span className="eyebrow" style={{ color: '#E2B655' }}>Live Campus Services</span>
                  <h3 style={{ fontSize: '1.2rem', color: '#fff', marginTop: '0.2rem' }}>
                    학사일정 · 급식 식단 · 첨부문서 바로가기
                  </h3>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-gold btn-sm" onClick={() => onOpenTab('meals')}>
                    오늘의 급식
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenTab('schedule')}>
                    학사일정
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenTab('documents')}>
                    216건 문서함
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 6 Categories Grid */}
        <div className="sec-head" style={{ marginTop: '1rem', marginBottom: '1.2rem' }}>
          <div>
            <span className="eyebrow">6 Disclosure Categories · 47 Items</span>
            <h2 style={{ fontSize: 'var(--step-2)' }}>학교알리미 6대 공시 분류</h2>
          </div>
          <span className="muted" style={{ fontSize: '0.86rem' }}>
            분류를 클릭하면 해당 영역의 모든 공시항목을 상세히 탐색할 수 있습니다.
          </span>
        </div>

        <div className="grid-6-cat" style={{ marginBottom: '2.2rem' }}>
          {categoryGroups.map(([catName, items]) => {
            const meta = CATEGORY_META[catName] ?? {
              icon: BookOpen,
              desc: '학교알리미 공시항목',
              accent: 'var(--pine)',
            };
            const Icon = meta.icon;
            const attSum = items.reduce((s, x) => s + x.attachmentCount, 0);
            return (
              <button
                key={catName}
                type="button"
                className="card card-hover"
                onClick={() => onOpenCategory(catName)}
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      color: meta.accent,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <Icon size={20} />
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <span className="badge badge-pine num">{items.length}개 항목</span>
                    {attSum > 0 && <span className="badge num">첨부 {attSum}</span>}
                  </div>
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', marginBottom: '0.25rem' }}>{catName}</h3>
                  <p className="muted" style={{ fontSize: '0.84rem' }}>{meta.desc}</p>
                </div>
                <div
                  style={{
                    marginTop: 'auto',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.8rem',
                    color: 'var(--accent-ink)',
                    fontWeight: 600,
                    paddingTop: '0.5rem',
                    borderTop: '1px solid var(--line)',
                  }}
                >
                  <span>항목 탐색하기</span>
                  <ArrowRight size={14} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Featured quick disclosures */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <span className="eyebrow">Quick Access</span>
              <h3 style={{ fontSize: '1.2rem', marginTop: '0.15rem' }}>자주 찾는 핵심 공시항목</h3>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onOpenTab('assistant')}
            >
              <FileText size={14} />
              <span>AI 종합 브리핑 생성</span>
            </button>
          </div>
          <div className="grid-3">
            {FEATURED_ITEMS.map((fi) => (
              <button
                key={fi.no}
                type="button"
                onClick={() => onOpenDisclosure(fi.no, fi.compare)}
                style={{
                  textAlign: 'left',
                  padding: '0.9rem 1rem',
                  borderRadius: 14,
                  border: '1px solid var(--line)',
                  background: 'var(--bg)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--gold)' }}>
                    {fi.no}
                  </span>
                  <span className="badge">{fi.tag}</span>
                </div>
                <strong style={{ fontSize: '0.94rem', color: 'var(--ink)' }}>{fi.label}</strong>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
