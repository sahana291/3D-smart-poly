import React, { useEffect, useState } from 'react';
import Greenhouse3D from './components/Greenhouse3D';
import AgriculturalSections from './components/AgriculturalSections';
import RosePage from './pages/RosePage';
import { useSensorTelemetry } from './hooks/useSensorTelemetry';

function readInitialCrop() {
  if (typeof window !== 'undefined' && window.location.hash.toLowerCase().includes('rose')) {
    return 'rose';
  }
  return 'tulsi';
}

export default function App() {
  const telemetry = useSensorTelemetry();
  const [activeCrop, setActiveCrop] = useState(readInitialCrop);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash.toLowerCase().includes('rose')) {
        setActiveCrop('rose');
      } else if (window.location.hash.toLowerCase().includes('tulsi')) {
        setActiveCrop('tulsi');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleSelectCrop = (crop) => {
    setActiveCrop(crop);
    window.history.replaceState(null, '', crop === 'rose' ? '#rose' : '#tulsi');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {/* Top Project Header: Displays SMARTPOLY project name and Digital Twin page selector */}
      <header className="sp-topbar" id="top">
        <div className="sp-topbar-brand">
          <span className="sp-brand-mark" aria-hidden="true" />
          <span className="sp-brand-name">SMARTPOLY</span>
          <span className="sp-brand-sub">Smart Greenhouse 3D Digital Twin</span>
        </div>

        <nav className="sp-crop-switcher" aria-label="Digital Twin Crop Selector">
          <button
            type="button"
            className={`sp-crop-btn ${activeCrop === 'tulsi' ? 'is-active' : ''}`}
            onClick={() => handleSelectCrop('tulsi')}
            aria-pressed={activeCrop === 'tulsi'}
          >
            Tulsi Digital Twin
          </button>
          <button
            type="button"
            className={`sp-crop-btn ${activeCrop === 'rose' ? 'is-active is-rose' : ''}`}
            onClick={() => handleSelectCrop('rose')}
            aria-pressed={activeCrop === 'rose'}
          >
            Rose Digital Twin
          </button>
        </nav>
      </header>

      {activeCrop === 'tulsi' ? (
        <>
          <Greenhouse3D telemetry={telemetry} />
          <AgriculturalSections telemetry={telemetry} />
        </>
      ) : (
        <RosePage telemetry={telemetry} />
      )}
    </>
  );
}
