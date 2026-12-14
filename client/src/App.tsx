import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { AssistantView } from './components/AssistantView';
import { AttachmentModal } from './components/AttachmentModal';
import { DisclosuresView } from './components/DisclosuresView';
import { DocumentsView } from './components/DocumentsView';
import { Header } from './components/Header';
import { HeroBanner } from './components/HeroBanner';
import { McpConsoleView } from './components/McpConsoleView';
import { MealsView } from './components/MealsView';
import { OverviewView } from './components/OverviewView';
import { ScheduleView } from './components/ScheduleView';
import type { AppTab, CatalogItem, McpStatus, SchoolOverviewData } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('overview');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('wonmook_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'light';
  });

  const [overview, setOverview] = useState<SchoolOverviewData | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [mcpStatus, setMcpStatus] = useState<McpStatus | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [scrollProg, setScrollProg] = useState(0);

  // Cross-tab navigation parameters
  const [disclosureTarget, setDisclosureTarget] = useState<{
    category?: string;
    itemNo?: string;
    compare?: boolean;
  }>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [assistantQuestion, setAssistantQuestion] = useState<string | undefined>(undefined);
  const [attachmentModal, setAttachmentModal] = useState<{
    id: string | null;
    highlight?: string;
  }>({ id: null });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('wonmook_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProg(h > 0 ? Math.min(1, Math.max(0, window.scrollY / h)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const refreshMcpStatus = useCallback(async () => {
    try {
      const st = await api.getMcpStatus();
      setMcpStatus(st);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    Promise.all([api.getOverview(), api.getMcpStatus()])
      .then(([ov, st]) => {
        setOverview(ov.overview);
        setCatalog(ov.catalog);
        setMcpStatus(st);
      })
      .catch((err) => {
        setInitError(err instanceof Error ? err.message : String(err));
      });
  }, []);

  const openDisclosure = (itemNo: string, compare = false) => {
    setDisclosureTarget({ category: '전체', itemNo, compare });
    setActiveTab('disclosures');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCategory = (categoryName: string) => {
    const firstInCat = catalog.find((c) => c.categoryName === categoryName);
    setDisclosureTarget({
      category: categoryName,
      itemNo: firstInCat?.gsHangmokNo,
      compare: false,
    });
    setActiveTab('disclosures');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openQuickSearch = (q: string) => {
    setSearchQuery(q);
    setActiveTab('documents');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAssistantWith = (q: string) => {
    setAssistantQuestion(q);
    setActiveTab('assistant');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab === 'mcp') refreshMcpStatus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div className="progress-bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${scrollProg})` }} />
      </div>

      <Header
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        mcpStatus={mcpStatus}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {activeTab === 'overview' && (
        <HeroBanner
          overview={overview}
          mcpStatus={mcpStatus}
          onQuickSearch={openQuickSearch}
          onAskAssistant={openAssistantWith}
        />
      )}

      <main style={{ flex: 1 }}>
        {initError && (
          <div className="wrap" style={{ paddingTop: '1.5rem' }}>
            <div className="error-box">
              <strong>MCP 서버 연결 오류:</strong> {initError}
            </div>
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewView
            overview={overview}
            catalog={catalog}
            onOpenDisclosure={openDisclosure}
            onOpenCategory={openCategory}
            onOpenTab={(t) => handleSelectTab(t)}
          />
        )}

        {activeTab === 'disclosures' && (
          <DisclosuresView
            catalog={catalog}
            initialCategory={disclosureTarget.category}
            initialItemNo={disclosureTarget.itemNo}
            initialCompare={disclosureTarget.compare}
            onOpenAttachment={(id) => setAttachmentModal({ id })}
          />
        )}

        {activeTab === 'documents' && (
          <DocumentsView
            initialQuery={searchQuery}
            onOpenAttachment={(id, highlight) => setAttachmentModal({ id, highlight })}
            onOpenDisclosure={(no) => openDisclosure(no)}
          />
        )}

        {activeTab === 'schedule' && <ScheduleView />}

        {activeTab === 'meals' && <MealsView />}

        {activeTab === 'assistant' && (
          <AssistantView
            initialQuestion={assistantQuestion}
            onConsumeInitialQuestion={() => setAssistantQuestion(undefined)}
            onOpenDisclosure={(no) => openDisclosure(no)}
            onOpenAttachment={(id) => setAttachmentModal({ id })}
            onOpenTab={(t) => handleSelectTab(t)}
          />
        )}

        {activeTab === 'mcp' && (
          <McpConsoleView
            mcpStatus={mcpStatus}
            onRefreshStatus={refreshMcpStatus}
          />
        )}
      </main>

      <footer className="site-footer">
        <div className="wrap site-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <img src="/img/logo-wide-light.png" alt="원묵고등학교" style={{ height: 32 }} />
          </div>
          <span className="spring">꿈과 이상을 실현하는 공교육의 새로운 모델</span>
          <span>
            wonmook-highschool MCP · 학교알리미(B100005364)
            {overview?.syncedAt ? ` · 동기화 ${overview.syncedAt.slice(0, 10)}` : ''}
          </span>
        </div>
      </footer>

      <AttachmentModal
        attachmentId={attachmentModal.id}
        initialHighlight={attachmentModal.highlight}
        onClose={() => setAttachmentModal({ id: null })}
      />
    </div>
  );
}
