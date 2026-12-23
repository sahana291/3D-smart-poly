import React, { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

const SESSION_STORAGE_KEY = 'smartpoly_assistant_session_v1';

const LANGUAGE_OPTIONS = [
  { id: 'auto', key: 'assistant.langAuto' },
  { id: 'en', key: 'assistant.langEn' },
  { id: 'ta', key: 'assistant.langTa' },
];

function renderFormattedReply(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="chat-spacer" />;

    if (trimmed.startsWith('### ')) {
      return (
        <h4 key={idx} className="chat-reply-heading">
          {trimmed.slice(4)}
        </h4>
      );
    }

    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const renderedParts = parts.map((part, pIdx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={pIdx} className="chat-inline-code">{part.slice(1, -1)}</code>;
      }
      return <React.Fragment key={pIdx}>{part}</React.Fragment>;
    });

    if (trimmed.startsWith('- ') || /^\d+\.\s/.test(trimmed)) {
      return (
        <p key={idx} className="chat-reply-bullet">
          {renderedParts}
        </p>
      );
    }

    return (
      <p key={idx} className="chat-reply-p">
        {renderedParts}
      </p>
    );
  });
}

function loadSessionMessages() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function AssistantPage({ telemetry }) {
  const { t } = useLanguage();
  const {
    connectionState = 'connecting',
    sensorData = null,
    fanStatus = 'OFF',
    askAssistant,
  } = telemetry || {};

  const [messages, setMessages] = useState(loadSessionMessages);
  const [inputText, setInputText] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('auto');
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const inputId = useId();
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
    } catch {
      // Ignore sessionStorage errors cleanly
    }
  }, [messages]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    bottomRef.current?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages, isSending]);

  const hasLiveSensor = connectionState === 'connected' && Boolean(sensorData);

  const sendMessage = async (rawPrompt) => {
    const cleanPrompt = String(rawPrompt || '').trim();
    if (!cleanPrompt || isSending) return;

    setErrorBanner('');
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: cleanPrompt,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputText('');
    setIsSending(true);

    try {
      if (!askAssistant) {
        setErrorBanner('Assistant client integration is unavailable.');
        return;
      }
      const res = await askAssistant(cleanPrompt, messages, preferredLanguage);
      if (!res.ok) {
        setErrorBanner(res.error || 'Assistant service returned an error.');
        return;
      }
      const payload = res.data;
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: payload.reply,
          inDomain: payload.in_domain,
          telemetryStatus: payload.telemetry_status,
        },
      ]);
    } finally {
      setIsSending(false);
      inputRef.current?.focus();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(inputText);
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter' && (e.nativeEvent?.isComposing || e.keyCode === 229)) {
      e.preventDefault();
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setErrorBanner('');
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
    inputRef.current?.focus();
  };

  return (
    <main className="chat-page" aria-label={t('assistant.title')}>
      <div className="chat-page-inner">
        {/* Top Header */}
        <header className="chat-topbar">
          <h1 className="chat-topbar-title">{t('assistant.title')}</h1>

          <div className="chat-header-controls">
            <div className="chat-lang-group" role="group" aria-label={t('langSwitch.ariaLabel')}>
              {LANGUAGE_OPTIONS.map((langOpt) => (
                <button
                  key={langOpt.id}
                  type="button"
                  className={`chat-lang-btn ${preferredLanguage === langOpt.id ? 'is-active' : ''}`}
                  onClick={() => setPreferredLanguage(langOpt.id)}
                  aria-pressed={preferredLanguage === langOpt.id}
                >
                  {t(langOpt.key)}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="chat-clear-btn"
              onClick={handleClearChat}
              disabled={messages.length === 0 || isSending}
            >
              {t('assistant.clearChat')}
            </button>
          </div>
        </header>

        {/* Slim Live Telemetry Status Bar */}
        <div
          className="chat-telemetry-strip"
          aria-label={hasLiveSensor ? t('assistant.telemetryConnectedAria') : t('assistant.telemetryUnavailableAria')}
          title={hasLiveSensor ? t('assistant.telemetryConnectedAria') : t('assistant.telemetryUnavailableAria')}
        >
          <span className={`chat-live-dot ${hasLiveSensor ? 'is-ok' : 'is-off'}`} aria-hidden="true" />
          <span className="chat-metric">
            {t('assistant.tempLabel')} <strong>{hasLiveSensor ? `${sensorData.temperature.toFixed(1)}°C` : '--'}</strong>
          </span>
          <span className="chat-metric-sep" aria-hidden="true">|</span>
          <span className="chat-metric">
            {t('assistant.humLabel')} <strong>{hasLiveSensor ? `${Math.round(sensorData.humidity)}%` : '--'}</strong>
          </span>
          <span className="chat-metric-sep" aria-hidden="true">|</span>
          <span className="chat-metric">
            {t('assistant.soilLabel')} <strong>{hasLiveSensor ? `${Math.round(sensorData.soil_moisture)}%` : '--'}</strong>
          </span>
          <span className="chat-metric-sep" aria-hidden="true">|</span>
          <span className="chat-metric">
            {t('assistant.lightLabel')} <strong>{hasLiveSensor ? `${Math.round(sensorData.light_intensity)} lux` : '--'}</strong>
          </span>
          <span className="chat-metric-sep" aria-hidden="true">|</span>
          <span className="chat-metric">
            {t('assistant.fanLabel')} <strong>{hasLiveSensor ? t(fanStatus === 'ON' ? 'status.on' : 'status.off') : '--'}</strong>
          </span>
        </div>

        {/* Continuous Chat Stream */}
        <section className="chat-shell" aria-label={t('assistant.title')}>
          <div className="chat-scroll-area">
            <div className="chat-messages-list">
              <div className="chat-row is-assistant">
                <div className="chat-bubble is-assistant">
                  <div className="chat-bubble-body">
                    {renderFormattedReply(t('assistant.welcome'))}
                  </div>
                </div>
              </div>

              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div key={msg.id} className={`chat-row ${isUser ? 'is-user' : 'is-assistant'}`}>
                    <div className={`chat-bubble ${isUser ? 'is-user' : 'is-assistant'}`}>
                      <div className="chat-bubble-body">
                        {isUser ? <p className="chat-reply-p">{msg.content}</p> : renderFormattedReply(msg.content)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="chat-row is-assistant" role="status" aria-live="polite" aria-label={t('assistant.sending')}>
                  <div className="chat-bubble is-assistant chat-typing-bubble">
                    <span className="chat-dot" />
                    <span className="chat-dot" />
                    <span className="chat-dot" />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          {errorBanner && (
            <div className="chat-error-banner" role="alert">
              <span>{errorBanner}</span>
            </div>
          )}

          <form className="chat-input-bar" onSubmit={handleSubmit}>
            <label htmlFor={inputId} className="chat-sr-only">
              {t('assistant.placeholder')}
            </label>
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              className="chat-input"
              maxLength={600}
              placeholder={t('assistant.placeholder')}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleInputKeyDown}
              disabled={isSending}
            />
            <button
              type="submit"
              className="chat-send-btn"
              disabled={isSending || !inputText.trim()}
            >
              {isSending ? t('assistant.sending') : t('assistant.send')}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
