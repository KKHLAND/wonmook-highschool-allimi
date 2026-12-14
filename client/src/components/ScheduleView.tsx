import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List, Radio, Search } from 'lucide-react';
import { api } from '../api';
import type { ScheduleEvent } from '../types';
import { MarkdownView } from './MarkdownView';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const QUICK_FILTERS = [
  { label: '전체', value: '' },
  { label: '고사·평가', value: '평가' },
  { label: '방학·개학', value: '방학' },
  { label: '입학·졸업', value: '식' },
  { label: '체험·행사', value: '체험' },
];

export function ScheduleView() {
  const [year, setYear] = useState('2026');
  const [month, setMonth] = useState(5); // default to active school month or current
  const [keyword, setKeyword] = useState('');
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [loading, setLoading] = useState(false);
  const [liveMd, setLiveMd] = useState<string | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  useEffect(() => {
    // Pick current month if within 2026, else May
    const now = new Date();
    if (now.getFullYear() === 2026) {
      setMonth(now.getMonth() + 1);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLiveMd(null);
    api
      .getSchedule({ year, keyword: keyword || undefined })
      .then((res) => {
        if (cancelled) return;
        setEvents(res.events ?? []);
        setDurationMs(res.durationMs);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, keyword]);

  const monthStr = String(month).padStart(2, '0');

  const monthEvents = useMemo(() => {
    return events.filter((e) => e.date.startsWith(`${year}${monthStr}`));
  }, [events, year, monthStr]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, ScheduleEvent[]>();
    for (const ev of monthEvents) {
      const list = map.get(ev.dateFormatted) ?? [];
      list.push(ev);
      map.set(ev.dateFormatted, list);
    }
    return map;
  }, [monthEvents]);

  const calendarCells = useMemo(() => {
    const y = Number(year);
    const firstDow = new Date(y, month - 1, 1).getDay();
    const daysInMonth = new Date(y, month, 0).getDate();
    const cells: Array<{ day: number | null; dateStr?: string }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        dateStr: `${year}-${monthStr}-${String(d).padStart(2, '0')}`,
      });
    }
    return cells;
  }, [year, month, monthStr]);

  const handlePrevMonth = () => {
    if (month === 1) {
      if (Number(year) > 2024) {
        setYear(String(Number(year) - 1));
        setMonth(12);
      }
    } else {
      setMonth((m) => m - 1);
    }
    setSelectedDay(null);
  };

  const handleNextMonth = () => {
    if (month === 12) {
      if (Number(year) < 2027) {
        setYear(String(Number(year) + 1));
        setMonth(1);
      }
    } else {
      setMonth((m) => m + 1);
    }
    setSelectedDay(null);
  };

  const handleLiveFetch = async () => {
    setLiveLoading(true);
    try {
      const res = await api.getSchedule({ year, month: monthStr, keyword: keyword || undefined, live: true });
      setLiveMd(res.markdown ?? '');
      setDurationMs(res.durationMs);
    } finally {
      setLiveLoading(false);
    }
  };

  const todayFormatted = (() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  })();

  const selectedDayEvents = selectedDay ? eventsByDate.get(selectedDay) ?? [] : [];

  return (
    <section className="page-sec">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <span className="chapter">
              Calendar<small>academic schedule · NEIS</small>
            </span>
            <h2>원묵고등학교 학사일정</h2>
          </div>
          <p className="lead">
            MCP 리소스 <code className="mono">wonmook://schedule</code> 및{' '}
            <code className="mono">get_academic_schedule</code> 도구로 2024~2026학년도 주요 학사일정을 확인합니다.
          </p>
        </div>

        {/* Controls */}
        <div className="card" style={{ marginBottom: '1.2rem', display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center' }}>
          <div className="pill-tabs">
            {['2026', '2025', '2024'].map((y) => (
              <button
                key={y}
                type="button"
                className={`pill-tab${year === y ? ' active' : ''}`}
                onClick={() => {
                  setYear(y);
                  setSelectedDay(null);
                }}
              >
                {y}년
              </button>
            ))}
          </div>

          <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 300 }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
            <input
              type="text"
              className="input"
              style={{ width: '100%', paddingLeft: 32, paddingBlock: '0.48rem' }}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="행사명 검색 (고사, 방학, 수능...)"
            />
          </div>

          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {QUICK_FILTERS.map((f) => (
              <button
                key={f.label}
                type="button"
                className={`badge ${keyword === f.value ? 'badge-pine' : ''}`}
                style={{ cursor: 'pointer', border: 0 }}
                onClick={() => {
                  setKeyword(f.value);
                  if (f.value) setViewMode('list');
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
            <div className="pill-tabs">
              <button
                type="button"
                className={`pill-tab${viewMode === 'calendar' ? ' active' : ''}`}
                onClick={() => setViewMode('calendar')}
              >
                <CalendarDays size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
                월간
              </button>
              <button
                type="button"
                className={`pill-tab${viewMode === 'list' ? ' active' : ''}`}
                onClick={() => setViewMode('list')}
              >
                <List size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
                연간 목록 ({events.length})
              </button>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleLiveFetch}
              disabled={liveLoading}
              title="학교알리미 NEIS API 실시간 조회 (live=true)"
            >
              <Radio size={14} />
              <span>{liveLoading ? '조회 중...' : '실시간'}</span>
            </button>
          </div>
        </div>

        {liveMd && (
          <div className="card" style={{ marginBottom: '1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <span className="badge badge-red">NEIS 실시간 조회 결과 ({year}년 {month}월)</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setLiveMd(null)}>
                닫기
              </button>
            </div>
            <MarkdownView markdown={liveMd} />
          </div>
        )}

        {loading ? (
          <div className="card loading-box">
            <span className="spinner" />
            <span>학사일정을 불러오는 중입니다...</span>
          </div>
        ) : viewMode === 'calendar' ? (
          <div style={{ display: 'grid', gap: '1.2rem' }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button type="button" className="icon-btn" onClick={handlePrevMonth} aria-label="이전 달">
                    <ChevronLeft size={18} />
                  </button>
                  <h3 className="num" style={{ fontSize: '1.45rem' }}>
                    {year}년 {month}월
                  </h3>
                  <button type="button" className="icon-btn" onClick={handleNextMonth} aria-label="다음 달">
                    <ChevronRight size={18} />
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <span className="badge badge-gold num">이달 일정 {monthEvents.length}건</span>
                  <span className="badge mono">MCP {durationMs}ms</span>
                </div>
              </div>

              <div className="cal-grid">
                {DOW.map((d, idx) => (
                  <div
                    key={d}
                    className="cal-dow"
                    style={{ color: idx === 0 ? 'var(--red)' : idx === 6 ? '#2E6FD8' : undefined }}
                  >
                    {d}
                  </div>
                ))}
                {calendarCells.map((cell, idx) => {
                  if (!cell.day || !cell.dateStr) {
                    return <div key={`empty-${idx}`} className="cal-cell empty" />;
                  }
                  const list = eventsByDate.get(cell.dateStr) ?? [];
                  const dow = idx % 7;
                  const isToday = cell.dateStr === todayFormatted;
                  const isSelected = cell.dateStr === selectedDay;
                  return (
                    <div
                      key={cell.dateStr}
                      className={`cal-cell${isToday ? ' today' : ''}`}
                      onClick={() => setSelectedDay(cell.dateStr!)}
                      style={{
                        cursor: 'pointer',
                        borderColor: isSelected ? 'var(--pine)' : undefined,
                        background: isSelected ? 'var(--surface-2)' : undefined,
                      }}
                    >
                      <span className={`cal-day num${dow === 0 ? ' sun' : dow === 6 ? ' sat' : ''}`}>
                        {cell.day}
                      </span>
                      {list.slice(0, 3).map((ev, eIdx) => {
                        const isHoliday = ev.dayType === '공휴일' || ev.dayType === '휴업일';
                        const isExam = /고사|평가|수능|모의/.test(ev.eventName);
                        return (
                          <span
                            key={eIdx}
                            className={`cal-ev${isHoliday ? ' holiday' : isExam ? ' exam' : ''}`}
                            title={ev.eventName}
                          >
                            {ev.eventName}
                          </span>
                        );
                      })}
                      {list.length > 3 && (
                        <span style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>
                          +{list.length - 3}건 더보기
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Selected day or Month summary list */}
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                <h3 style={{ fontSize: '1.15rem' }}>
                  {selectedDay ? `${selectedDay} 상세 일정` : `${year}년 ${month}월 주요 일정`}
                </h3>
                {selectedDay && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedDay(null)}>
                    월 전체 보기
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                {(selectedDay ? selectedDayEvents : monthEvents).map((ev, idx) => (
                  <div
                    key={`${ev.date}-${ev.eventName}-${idx}`}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.7rem 0.9rem',
                      borderRadius: 12,
                      background: 'var(--bg)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                      <span className="mono num" style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--gold)' }}>
                        {ev.dateFormatted}
                      </span>
                      <strong style={{ fontSize: '0.92rem' }}>{ev.eventName}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {ev.gradeTargets.length > 0 && (
                        <span className="badge">{ev.gradeTargets.join(', ')}</span>
                      )}
                      {ev.dayType && ev.dayType !== '해당없음' && (
                        <span className="badge badge-red">{ev.dayType}</span>
                      )}
                    </div>
                  </div>
                ))}
                {(selectedDay ? selectedDayEvents : monthEvents).length === 0 && (
                  <p className="muted" style={{ textAlign: 'center', padding: '1.4rem' }}>
                    등록된 학사일정이 없습니다.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* List view */
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>행사명</th>
                  <th>대상 학년</th>
                  <th>구분</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev, idx) => (
                  <tr key={`${ev.date}-${ev.eventName}-${idx}`}>
                    <td className="mono num" style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {ev.dateFormatted}
                    </td>
                    <td>
                      <strong>{ev.eventName}</strong>
                    </td>
                    <td>{ev.gradeTargets.join(', ') || '전체'}</td>
                    <td>
                      {ev.dayType && ev.dayType !== '해당없음' ? (
                        <span className="badge badge-red">{ev.dayType}</span>
                      ) : (
                        <span className="muted">-</span>
                      )}
                    </td>
                  </tr>
                ))}
                {events.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: '2rem' }} className="muted">
                      일치하는 학사일정이 없습니다.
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
