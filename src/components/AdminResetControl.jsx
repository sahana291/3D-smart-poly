import React, { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

/**
 * Shared simulation reset control.
 * - Local dev (unauthenticated): 1-click RESET SIM.
 * - Production / token-protected backend: requires in-memory admin token (never stored or bundled).
 */
export default function AdminResetControl({
  disabled,
  isResetting,
  resetRequiresAuth,
  resetError,
  onClearResetError,
  onBeforeReset,
  onResetSimulation,
}) {
  const [promptOpen, setPromptOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const { t } = useLanguage();

  if (!resetRequiresAuth) {
    return (
      <button
        type="button"
        className="growth-reset-btn"
        onClick={() => {
          onBeforeReset?.();
          onResetSimulation?.();
        }}
        disabled={disabled || isResetting}
      >
        {isResetting ? '...' : t('resetCtrl.resetSim')}
      </button>
    );
  }

  const handleClose = () => {
    setPromptOpen(false);
    setTokenInput('');
    onClearResetError?.();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const submitted = tokenInput.trim();
    if (!submitted) return;
    onBeforeReset?.();
    const result = await onResetSimulation?.(submitted);
    setTokenInput('');
    if (result?.ok) {
      setPromptOpen(false);
    }
  };

  return (
    <div className="admin-reset-wrap">
      {!promptOpen ? (
        <button
          type="button"
          className="growth-reset-btn"
          onClick={() => {
            onClearResetError?.();
            setPromptOpen(true);
          }}
          disabled={disabled || isResetting}
          title={t('resetCtrl.adminResetTitle')}
        >
          {isResetting ? '...' : t('resetCtrl.adminReset')}
        </button>
      ) : (
        <form className="admin-reset-form" onSubmit={handleSubmit}>
          <input
            type="password"
            className="admin-token-input"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder={t('resetCtrl.placeholder')}
            aria-label={t('resetCtrl.adminReset')}
            autoComplete="off"
            spellCheck={false}
            disabled={isResetting}
          />
          <button
            type="submit"
            className="growth-reset-btn"
            disabled={disabled || isResetting || !tokenInput.trim()}
          >
            {isResetting ? '...' : t('resetCtrl.ok')}
          </button>
          <button
            type="button"
            className="growth-reset-btn"
            onClick={handleClose}
            disabled={isResetting}
          >
            {t('resetCtrl.esc')}
          </button>
        </form>
      )}
      {resetError && (
        <div className="admin-reset-error" role="status">
          {resetError}
        </div>
      )}
    </div>
  );
}
