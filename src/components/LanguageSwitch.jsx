import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export default function LanguageSwitch({ compact = false }) {
  const { lang, setLang, t } = useLanguage();

  return (
    <div
      className={`canopy-lang-switch ${compact ? 'is-compact' : ''}`}
      role="group"
      aria-label={t('langSwitch.ariaLabel')}
      data-testid="dashboard-language-switch"
    >
      <button
        type="button"
        className={`canopy-lang-btn ${lang === 'en' ? 'is-active' : ''}`}
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
      >
        <span aria-hidden="true">🇬🇧</span>
        <span>{t('langSwitch.enLabel')}</span>
      </button>
      <button
        type="button"
        className={`canopy-lang-btn ${lang === 'ta' ? 'is-active' : ''}`}
        onClick={() => setLang('ta')}
        aria-pressed={lang === 'ta'}
      >
        <span aria-hidden="true">🇮🇳</span>
        <span>{t('langSwitch.taLabel')}</span>
      </button>
    </div>
  );
}
