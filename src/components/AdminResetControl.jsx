import React, { useState } from 'react';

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
        {isResetting ? '...' : 'RESET SIM'}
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
          title="Admin authentication required for simulation reset"
        >
          {isResetting ? '...' : 'ADMIN RESET'}
        </button>
      ) : (
        <form className="admin-reset-form" onSubmit={handleSubmit}>
          <input
            type="password"
            className="admin-token-input"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Admin token"
            aria-label="Administrator reset token"
            autoComplete="off"
            spellCheck={false}
            disabled={isResetting}
          />
          <button
            type="submit"
            className="growth-reset-btn"
            disabled={disabled || isResetting || !tokenInput.trim()}
          >
            {isResetting ? '...' : 'OK'}
          </button>
          <button
            type="button"
            className="growth-reset-btn"
            onClick={handleClose}
            disabled={isResetting}
          >
            ESC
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
