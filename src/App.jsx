import React, { useEffect, useState } from 'react';
import Greenhouse3D from './components/Greenhouse3D';
import AnalyticsPage from './pages/AnalyticsPage';
import StressAndFanPage from './pages/StressAndFanPage';
import RosePage from './pages/RosePage';
import AiFarmingIntelligencePage from './pages/AiFarmingIntelligencePage';
import EconomicsPage from './pages/EconomicsPage';
import AssistantPage from './pages/AssistantPage';
import LanguageSwitch from './components/LanguageSwitch';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { useSensorTelemetry } from './hooks/useSensorTelemetry';

const HASH_TO_STATE = {
  '#rose': { page: 'digital-twin', crop: 'rose' },
  '#analytics': { page: 'analytics' },
  '#stress-fan-ai': { page: 'stress-fan-ai' },
  '#ai-farming-intelligence': { page: 'ai-farming-intelligence' },
  '#economics': { page: 'economics' },
  '#assistant': { page: 'assistant' },
  '#tulsi': { page: 'digital-twin', crop: 'tulsi' },
};

function readInitialRoute() {
  if (typeof window !== 'undefined') {
    const h = window.location.hash.toLowerCase();
    for (const [hash, target] of Object.entries(HASH_TO_STATE)) {
      if (h.includes(hash.slice(1))) {
        return {
          page: target.page,
          crop: target.crop || 'tulsi',
        };
      }
    }
  }
  return { page: 'digital-twin', crop: 'tulsi' };
}

function AppShell() {
  const telemetry = useSensorTelemetry();
  const { t } = useLanguage();
  const initialRoute = readInitialRoute();
  const [greenhouseCrop, setGreenhouseCrop] = useState(initialRoute.crop);
  const [activePage, setActivePage] = useState(initialRoute.page);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const onHashChange = () => {
      const next = readInitialRoute();
      setActivePage(next.page);
      if (window.location.hash.toLowerCase().includes('rose')) {
        setGreenhouseCrop('rose');
      } else if (window.location.hash.toLowerCase().includes('tulsi')) {
        setGreenhouseCrop('tulsi');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const syncHash = (pageId, cropKey) => {
    if (pageId === 'digital-twin') {
      window.history.replaceState(null, '', cropKey === 'rose' ? '#rose' : '#tulsi');
    } else {
      window.history.replaceState(null, '', `#${pageId}`);
    }
  };

  const handleSelectPage = (pageId) => {
    setActivePage(pageId);
    setMobileNavOpen(false);
    syncHash(pageId, greenhouseCrop);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSwitchGreenhouseCrop = (nextCrop) => {
    setGreenhouseCrop(nextCrop);
    setMobileNavOpen(false);
    // Keep current page aligned to the newly selected greenhouse crop
    syncHash(activePage, nextCrop);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const isRose = greenhouseCrop === 'rose';

  const navItems = [
    {
      id: 'digital-twin',
      label: isRose ? t('nav.roseTwin') : t('nav.tulsiTwin'),
      icon: (
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M3.5 9.2 10 3.8l6.5 5.4v6.6a1.2 1.2 0 0 1-1.2 1.2H4.7a1.2 1.2 0 0 1-1.2-1.2V9.2Z" />
          <path d="M8 17v-5h4v5" />
        </svg>
      ),
    },
    {
      id: 'analytics',
      label: t('nav.analytics'),
      icon: (
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M4.5 15.5V9.5M10 15.5V4.5M15.5 15.5v-3.5" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'stress-fan-ai',
      label: t('nav.stressFanAi'),
      icon: (
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="10" cy="10" r="2.2" />
          <path d="M10 7.8c0-2.5 2-4 3.5-3.3 1.4.6.8 3.2-1.6 4.2M12.2 10c2.5 0 4 2 3.3 3.5-.6 1.4-3.2.8-4.2-1.6M10 12.2c0 2.5-2 4-3.5 3.3-1.4-.6-.8-3.2 1.6-4.2M7.8 10c-2.5 0-4-2-3.3-3.5.6-1.4 3.2-.8 4.2 1.6" />
        </svg>
      ),
    },
    {
      id: 'ai-farming-intelligence',
      label: t('nav.aiFarming'),
      shortLabel: t('nav.aiFarming'),
      icon: (
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1.4" />
          <rect x="11" y="3.5" width="5.5" height="5.5" rx="1.4" />
          <rect x="3.5" y="11" width="5.5" height="5.5" rx="1.4" />
          <rect x="11" y="11" width="5.5" height="5.5" rx="1.4" />
        </svg>
      ),
    },
    {
      id: 'economics',
      label: t('nav.economics'),
      icon: (
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M4 14.5 8 10.5l3 2.5 5-6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13 7h3v3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'assistant',
      label: t('nav.assistant'),
      icon: (
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v5a2.5 2.5 0 0 1-2.5 2.5H9l-3.8 3.2V13H6.5A2.5 2.5 0 0 1 4 10.5v-5Z" strokeLinejoin="round" />
          <path d="M7.5 7.2h5M7.5 9.8h3.5" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  return (
    <div className="canopy-app-shell" id="top">
      {/* Compact Mobile Header Bar — SMARTPOLY + Language Switch + Tulsi/Rose Toggle + Menu */}
      <header className="canopy-mobile-bar">
        <div className="canopy-brand">
          <span className="canopy-brand-bold">{t('brand')}</span>
        </div>

        <div className="canopy-mobile-actions">
          <LanguageSwitch compact />
          <div className="canopy-crop-mini-switch" role="group" aria-label="Greenhouse Crop Switcher">
            <button
              type="button"
              className={`canopy-crop-pill ${!isRose ? 'is-active' : ''}`}
              onClick={() => handleSwitchGreenhouseCrop('tulsi')}
            >
              {t('nav.tulsiShort')}
            </button>
            <button
              type="button"
              className={`canopy-crop-pill ${isRose ? 'is-active' : ''}`}
              onClick={() => handleSwitchGreenhouseCrop('rose')}
            >
              {t('nav.roseShort')}
            </button>
          </div>
          <button
            type="button"
            className="canopy-menu-btn"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-expanded={mobileNavOpen}
            aria-label="Toggle Navigation Menu"
          >
            {mobileNavOpen ? t('nav.close') : t('nav.menu')}
          </button>
        </div>
      </header>

      {/* Clean Left Sidebar Navigation */}
      <aside
        className={`canopy-sidebar ${mobileNavOpen ? 'is-open' : ''}`}
        aria-label="SMARTPOLY Navigation"
      >
        <div className="canopy-sidebar-top">
          <div className="canopy-brand">
            <span className="canopy-brand-bold">SMARTPOLY</span>
          </div>

          <nav className="canopy-nav" aria-label="Greenhouse Pages">
            {navItems.map((item) => {
              const isCurrent = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`canopy-nav-item ${isCurrent ? 'is-active' : ''}`}
                  onClick={() => handleSelectPage(item.id)}
                  aria-pressed={isCurrent}
                  aria-label={item.label}
                >
                  <span className="canopy-nav-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="canopy-nav-text">{item.shortLabel || item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="canopy-sidebar-foot">
          <LanguageSwitch />
        </div>
      </aside>

      {/* Main Content Area with Persistent Top Crop Context Bar */}
      <div className="canopy-main-viewport">
        <div className="canopy-context-topbar">
          <span className="canopy-context-label">
            {t('nav.activeCropLabel')}{' '}
            <strong>{isRose ? t('nav.roseCropName') : t('nav.tulsiCropName')}</strong>
          </span>
          <div className="canopy-seg-group" role="group" aria-label="Switch Between Tulsi and Rose">
            <button
              type="button"
              className={`canopy-seg-btn ${!isRose ? 'is-active' : ''}`}
              onClick={() => handleSwitchGreenhouseCrop('tulsi')}
              aria-pressed={!isRose}
            >
              {t('nav.tulsiTwin')}
            </button>
            <button
              type="button"
              className={`canopy-seg-btn ${isRose ? 'is-active' : ''}`}
              onClick={() => handleSwitchGreenhouseCrop('rose')}
              aria-pressed={isRose}
            >
              {t('nav.roseTwin')}
            </button>
          </div>
        </div>

        {activePage === 'digital-twin' && (
          isRose ? (
            <RosePage telemetry={telemetry} onOpenAnalytics={() => handleSelectPage('analytics')} />
          ) : (
            <Greenhouse3D telemetry={telemetry} onOpenAnalytics={() => handleSelectPage('analytics')} />
          )
        )}
        {activePage === 'analytics' && (
          <AnalyticsPage telemetry={telemetry} crop={greenhouseCrop} />
        )}
        {activePage === 'stress-fan-ai' && (
          <StressAndFanPage telemetry={telemetry} crop={greenhouseCrop} />
        )}
        {activePage === 'ai-farming-intelligence' && (
          <AiFarmingIntelligencePage telemetry={telemetry} />
        )}
        {activePage === 'economics' && (
          <EconomicsPage crop={greenhouseCrop} telemetry={telemetry} />
        )}
        {activePage === 'assistant' && (
          <AssistantPage telemetry={telemetry} />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppShell />
    </LanguageProvider>
  );
}
