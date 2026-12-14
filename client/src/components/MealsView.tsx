import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, Info, Search, UtensilsCrossed } from 'lucide-react';
import { api } from '../api';
import type { MealEntry } from '../types';

const ALLERGY_MAP: Record<string, string> = {
  '1': '난류',
  '2': '우유',
  '3': '메밀',
  '4': '땅콩',
  '5': '대두',
  '6': '밀',
  '7': '고등어',
  '8': '게',
  '9': '새우',
  '10': '돼지고기',
  '11': '복숭아',
  '12': '토마토',
  '13': '아황산류',
  '14': '호두',
  '15': '닭고기',
  '16': '쇠고기',
  '17': '오징어',
  '18': '조개류',
};

const POPULAR_MENUS = ['돈까스', '떡볶이', '치킨', '비빔밥', '갈비', '파스타', '딸기', '김치볶음밥'];

function parseDish(raw: string) {
  const m = raw.match(/^(.+?)\s*\(([0-9.]+)\)\s*$/);
  if (!m) return { name: raw, codes: [] as string[] };
  return {
    name: m[1].trim(),
    codes: m[2].split('.').filter(Boolean),
  };
}

function parseMacros(nutritionInfo?: string) {
  if (!nutritionInfo) return null;
  const carb = Number(nutritionInfo.match(/탄수화물\(g\)\s*:\s*([\d.]+)/)?.[1] ?? 0);
  const protein = Number(nutritionInfo.match(/단백질\(g\)\s*:\s*([\d.]+)/)?.[1] ?? 0);
  const fat = Number(nutritionInfo.match(/지방\(g\)\s*:\s*([\d.]+)/)?.[1] ?? 0);
  const total = carb + protein + fat;
  if (total <= 0) return null;
  return {
    carb,
    protein,
    fat,
    carbPct: (carb / total) * 100,
    proteinPct: (protein / total) * 100,
    fatPct: (fat / total) * 100,
  };
}

export function MealsView() {
  const [allMeals, setAllMeals] = useState<MealEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [showAllergyLegend, setShowAllergyLegend] = useState(false);
  const [expandedOrigin, setExpandedOrigin] = useState<Record<string, boolean>>({});
  const [durationMs, setDurationMs] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getMeals()
      .then((res) => {
        if (cancelled) return;
        const meals = res.meals ?? [];
        setAllMeals(meals);
        setDurationMs(res.durationMs);

        // Pick closest date to today, or latest available meal date
        const dates = [...new Set(meals.map((m) => m.dateFormatted))].sort();
        if (dates.length > 0) {
          const now = new Date();
          const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const exactOrNext = dates.find((d) => d >= todayStr);
          setSelectedDate(exactOrNext ?? dates[dates.length - 1]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const availableDates = useMemo(() => {
    return [...new Set(allMeals.map((m) => m.dateFormatted))].sort();
  }, [allMeals]);

  const keywordMatches = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return [];
    return allMeals.filter((m) => m.dishes.some((d) => d.toLowerCase().includes(kw)));
  }, [allMeals, keyword]);

  const dayMeals = useMemo(() => {
    if (!selectedDate) return [];
    return allMeals.filter((m) => m.dateFormatted === selectedDate);
  }, [allMeals, selectedDate]);

  const curIdx = availableDates.indexOf(selectedDate);
  const canPrev = curIdx > 0;
  const canNext = curIdx >= 0 && curIdx < availableDates.length - 1;

  const weekdayLabel = (dateStr: string) => {
    if (!dateStr) return '';
    const d = new Date(`${dateStr}T00:00:00`);
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${dateStr} (${days[d.getDay()]})`;
  };

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Dining<small>school meals · nutrition</small>
            </span>
            <h2>원묵고등학교 급식 식단표</h2>
          </div>
          <p className="lead">
            MCP 리소스 <code className="mono">wonmook://meals</code>와{' '}
            <code className="mono">get_school_meals</code> 도구로 중식·석식 메뉴, 칼로리, 탄단지 영양비율, 알레르기 정보를 확인합니다.
          </p>
        </div>

        {/* Controls */}
        <div className="card" style={{ marginBottom: '1.2rem', display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <button
                type="button"
                className="icon-btn"
                disabled={!canPrev}
                onClick={() => canPrev && setSelectedDate(availableDates[curIdx - 1])}
                aria-label="이전 급식일"
              >
                <ChevronLeft size={18} />
              </button>
              <select
                className="select num"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setKeyword('');
                }}
                aria-label="급식 날짜 선택"
              >
                {availableDates.map((d) => (
                  <option key={d} value={d}>
                    {weekdayLabel(d)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="icon-btn"
                disabled={!canNext}
                onClick={() => canNext && setSelectedDate(availableDates[curIdx + 1])}
                aria-label="다음 급식일"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
              <input
                type="text"
                className="input"
                style={{ width: '100%', paddingLeft: 32, paddingBlock: '0.48rem' }}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="좋아하는 메뉴 검색 (예: 치즈돈까스, 떡볶이, 한라봉...)"
              />
            </div>

            <button
              type="button"
              className={`btn btn-sm ${showAllergyLegend ? 'btn-pine' : 'btn-outline'}`}
              onClick={() => setShowAllergyLegend((v) => !v)}
            >
              <Info size={14} />
              <span>알레르기 18종 번호표</span>
            </button>
            <span className="badge mono">총 {allMeals.length}식 · {durationMs}ms</span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: '0.8rem' }}>인기 메뉴 찾기:</span>
            {POPULAR_MENUS.map((m) => (
              <button
                key={m}
                type="button"
                className={`badge ${keyword === m ? 'badge-gold' : ''}`}
                style={{ cursor: 'pointer', border: 0 }}
                onClick={() => setKeyword(keyword === m ? '' : m)}
              >
                {m}
              </button>
            ))}
          </div>

          {showAllergyLegend && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.35rem',
                paddingTop: '0.7rem',
                borderTop: '1px dashed var(--line)',
                fontSize: '0.76rem',
              }}
            >
              {Object.entries(ALLERGY_MAP).map(([code, name]) => (
                <span key={code} className="badge">
                  <strong className="mono">{code}</strong> {name}
                </span>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="card loading-box">
            <span className="spinner" />
            <span>급식 식단 데이터를 불러오는 중입니다...</span>
          </div>
        ) : keyword.trim() ? (
          /* Keyword search results */
          <div style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>“{keyword}”</strong> 포함 식단 <strong className="num">{keywordMatches.length}건</strong>
              </span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setKeyword('')}>
                일별 보기로 돌아가기
              </button>
            </div>
            <div className="grid-2">
              {keywordMatches.slice(0, 24).map((m, idx) => (
                <article key={`${m.date}-${m.mealType}-${idx}`} className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(m.dateFormatted);
                        setKeyword('');
                      }}
                      style={{
                        background: 'none',
                        border: 0,
                        padding: 0,
                        cursor: 'pointer',
                        fontWeight: 700,
                        color: 'var(--accent-ink)',
                        fontSize: '0.96rem',
                      }}
                    >
                      {weekdayLabel(m.dateFormatted)}
                    </button>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <span className={`badge ${m.mealType === '중식' ? 'badge-pine' : 'badge-gold'}`}>
                        {m.mealType}
                      </span>
                      {m.calories && <span className="badge num">{m.calories}</span>}
                    </div>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'grid', gap: '0.25rem', fontSize: '0.88rem' }}>
                    {m.dishes.map((d, dIdx) => {
                      const parsed = parseDish(d);
                      const isHit = parsed.name.toLowerCase().includes(keyword.trim().toLowerCase());
                      return (
                        <li key={dIdx}>
                          <span style={{ fontWeight: isHit ? 700 : 400, background: isHit ? 'var(--gold-soft)' : undefined, paddingInline: isHit ? 4 : 0, borderRadius: 4 }}>
                            {parsed.name}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              ))}
            </div>
            {keywordMatches.length === 0 && (
              <div className="card muted" style={{ textAlign: 'center', padding: '2.4rem' }}>
                해당 메뉴가 포함된 급식 기록이 없습니다.
              </div>
            )}
          </div>
        ) : (
          /* Selected date Lunch & Dinner cards */
          <div className="grid-2">
            {dayMeals.map((m) => {
              const macros = parseMacros(m.nutritionInfo);
              const key = `${m.date}-${m.mealType}`;
              const originOpen = Boolean(expandedOrigin[key]);
              return (
                <article key={key} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--line)', paddingBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 11,
                          background: m.mealType === '중식' ? 'var(--pine)' : 'var(--gold)',
                          color: m.mealType === '중식' ? '#fff' : '#1B1606',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <UtensilsCrossed size={18} />
                      </div>
                      <div>
                        <h3 style={{ fontSize: '1.25rem' }}>{m.mealType}</h3>
                        <span className="muted num" style={{ fontSize: '0.8rem' }}>
                          {weekdayLabel(m.dateFormatted)}
                        </span>
                      </div>
                    </div>
                    {m.calories && (
                      <span className="badge badge-gold num" style={{ fontSize: '0.84rem', padding: '0.32rem 0.75rem' }}>
                        <Flame size={14} />
                        {m.calories}
                      </span>
                    )}
                  </div>

                  {/* Dishes */}
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.45rem' }}>
                    {m.dishes.map((dish, dIdx) => {
                      const { name, codes } = parseDish(dish);
                      const tooltip = codes.map((c) => `${c}.${ALLERGY_MAP[c] ?? c}`).join(', ');
                      return (
                        <li
                          key={dIdx}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.6rem',
                            padding: '0.5rem 0.75rem',
                            borderRadius: 10,
                            background: 'var(--bg)',
                          }}
                        >
                          <strong style={{ fontWeight: 600, fontSize: '0.94rem' }}>{name}</strong>
                          {codes.length > 0 && (
                            <span
                              className="mono muted"
                              style={{ fontSize: '0.72rem', flex: 'none' }}
                              title={`알레르기 유발물질: ${tooltip}`}
                            >
                              {codes.join('·')}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {/* Macronutrients Bar */}
                  {macros && (
                    <div style={{ paddingTop: '0.6rem', borderTop: '1px dashed var(--line)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.4rem' }} className="num">
                        <span><strong style={{ color: 'var(--accent-ink)' }}>탄수화물</strong> {macros.carb}g</span>
                        <span><strong style={{ color: 'var(--gold)' }}>단백질</strong> {macros.protein}g</span>
                        <span><strong style={{ color: 'var(--red)' }}>지방</strong> {macros.fat}g</span>
                      </div>
                      <div style={{ display: 'flex', height: 9, borderRadius: 5, overflow: 'hidden', background: 'var(--surface-2)' }}>
                        <span style={{ width: `${macros.carbPct}%`, background: 'var(--pine)' }} />
                        <span style={{ width: `${macros.proteinPct}%`, background: 'var(--gold)' }} />
                        <span style={{ width: `${macros.fatPct}%`, background: 'var(--red)' }} />
                      </div>
                    </div>
                  )}

                  {/* Nutrition & Origin toggle */}
                  {(m.nutritionInfo || m.originInfo) && (
                    <div style={{ marginTop: 'auto' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ width: '100%' }}
                        onClick={() =>
                          setExpandedOrigin((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                      >
                        {originOpen ? '세부 영양·원산지 접기' : '세부 영양·원산지 정보 보기'}
                      </button>
                      {originOpen && (
                        <div style={{ marginTop: '0.65rem', fontSize: '0.78rem', color: 'var(--muted)', display: 'grid', gap: '0.45rem', background: 'var(--bg)', padding: '0.8rem', borderRadius: 10 }}>
                          {m.nutritionInfo && (
                            <div>
                              <strong style={{ color: 'var(--ink)' }}>영양정보: </strong>
                              {m.nutritionInfo}
                            </div>
                          )}
                          {m.originInfo && (
                            <div>
                              <strong style={{ color: 'var(--ink)' }}>원산지: </strong>
                              {m.originInfo}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
