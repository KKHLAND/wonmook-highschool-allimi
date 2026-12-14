import {
  BookOpen,
  CalendarDays,
  FileSearch,
  Home,
  Moon,
  Sparkles,
  Sun,
  Terminal,
  UtensilsCrossed,
} from 'lucide-react';
import type { AppTab, McpStatus } from '../types';

interface Props {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  mcpStatus: McpStatus | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
  { id: 'overview', label: '학교 현황', icon: Home },
  { id: 'disclosures', label: '공시 자료', icon: BookOpen },
  { id: 'documents', label: '검색·문서', icon: FileSearch },
  { id: 'schedule', label: '학사일정', icon: CalendarDays },
  { id: 'meals', label: '급식 식단', icon: UtensilsCrossed },
  { id: 'assistant', label: 'MCP 어시스턴트', icon: Sparkles },
  { id: 'mcp', label: 'MCP 콘솔', icon: Terminal },
];

export function Header({
  activeTab,
  onSelectTab,
  mcpStatus,
  theme,
  onToggleTheme,
}: Props) {
  const connected = mcpStatus?.connected ?? false;
  const toolCount = mcpStatus?.counts.tools ?? 11;

  return (
    <header className="topbar">
      <div className="wrap topbar-inner">
        <button
          className="brand-btn"
          onClick={() => onSelectTab('overview')}
          aria-label="원묵고등학교 학교알리미 MCP 포털 홈"
        >
          <img
            src={theme === 'dark' ? '/img/logo-wide-light.png' : '/img/logo-wide-dark.png'}
            alt="원묵고등학교"
          />
          <span className="brand-sub">MCP 포털</span>
        </button>

        <nav className="nav-tabs" aria-label="주요 메뉴">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-tab${activeTab === id ? ' active' : ''}`}
              onClick={() => onSelectTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          <button
            className="mcp-pill"
            onClick={() => onSelectTab('mcp')}
            title="MCP 서버 연결 상태 및 콘솔 열기"
          >
            <span className={`mcp-dot${connected ? '' : ' off'}`} />
            <span>{connected ? `MCP 연결 · ${toolCount}도구` : 'MCP 연결 대기'}</span>
          </button>
          <button
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
            title={theme === 'dark' ? '라이트 모드' : '다크 모드'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}
