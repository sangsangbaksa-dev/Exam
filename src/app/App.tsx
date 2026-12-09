import { useEffect, type ReactNode } from 'react';
import { useLibrary } from './library';
import { go, useRoute } from './router';
import { useSession } from './session';
import { UiLayer } from '../components/ui';
import { Lobby } from '../features/Lobby';
import { Setup } from '../features/Setup';
import { ExamRoom } from '../features/exam/ExamRoom';
import { Result } from '../features/Result';
import { Records } from '../features/Records';
import { Papers, PaperEdit } from '../features/Papers';
import { Notes } from '../features/Notes';
import { Stats } from '../features/Stats';
import { SettingsView } from '../features/SettingsView';

const NAV = [
  { path: '', label: '로비', icon: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z' },
  { path: 'papers', label: '시험지', icon: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7' },
  { path: 'records', label: '기록', icon: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h3' },
  { path: 'notes', label: '오답노트', icon: 'M5 4h11l3 3v13H5zM8 9l2 2 4-4M8 15h8' },
  { path: 'stats', label: '통계', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
];

export function App() {
  const ready = useLibrary((s) => s.ready);
  const session = useSession((s) => s.session);
  const route = useRoute();

  useEffect(() => {
    void useLibrary.getState().load();
  }, []);

  if (!ready) return <div className="boot">본령</div>;

  if (session) {
    return (
      <>
        <ExamRoom />
        <UiLayer />
      </>
    );
  }

  const [section = '', id] = route.path;
  let view: ReactNode;
  switch (section) {
    case '':
      view = <Lobby />;
      break;
    case 'setup':
      view = <Setup query={route.query} />;
      break;
    case 'papers':
      view = id ? <PaperEdit id={id} /> : <Papers />;
      break;
    case 'records':
      view = id ? <Result id={id} /> : <Records />;
      break;
    case 'notes':
      view = <Notes />;
      break;
    case 'stats':
      view = <Stats />;
      break;
    case 'settings':
      view = <SettingsView />;
      break;
    default:
      view = <Lobby />;
  }

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => {
        e.preventDefault();
        document.getElementById('main')?.focus();
      }}>
        본문으로
      </a>
      <header className="rail">
        <button className="brand" onClick={() => go('/')} aria-label="본령 로비로">
          <BrandMark />
          <span className="brand-name">본령</span>
        </button>
        <nav className="nav" aria-label="주 메뉴">
          {NAV.map((n) => (
            <a key={n.path} href={`#/${n.path}`} className="nav-item" aria-current={section === n.path ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
                <path d={n.icon} />
              </svg>
              <span>{n.label}</span>
            </a>
          ))}
        </nav>
        <a href="#/settings" className="nav-item nav-settings" aria-current={section === 'settings' ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
          </svg>
          <span>설정</span>
        </a>
      </header>
      <main id="main" className="main" tabIndex={-1}>
        {view}
      </main>
      <UiLayer />
    </div>
  );
}

export function BrandMark({ size = 28 }: { size?: number }) {
  // 마킹된 답안지 칸 하나
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="3" fill="#fff" stroke="#d6436b" strokeWidth="2" />
      <ellipse cx="16" cy="16" rx="6.5" ry="10" fill="#111" />
    </svg>
  );
}
