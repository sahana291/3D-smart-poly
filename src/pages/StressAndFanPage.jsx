import React from 'react';
import PlantStressMonitor from '../components/PlantStressMonitor';
import PredictiveFanControl from '../components/PredictiveFanControl';

export default function StressAndFanPage({ telemetry, crop = 'tulsi' }) {
  const activeCrop = crop === 'rose' ? 'rose' : 'tulsi';

  return (
    <main className="canopy-subpage" aria-label="Plant Stress and Predictive Fan AI">
      <div className="sp-container">
        <div className="canopy-page-head">
          <div>
            <span className="sp-eyebrow">
              {activeCrop === 'rose' ? 'ROSE HEALTH & VENTILATION AI' : 'TULSI HEALTH & VENTILATION AI'}
            </span>
            <h1 className="canopy-sub-h1">Stress &amp; Fan AI</h1>
          </div>
        </div>

        <PlantStressMonitor telemetry={telemetry} crop={activeCrop} />

        <div id="smartpoly-automation">
          <PredictiveFanControl telemetry={telemetry} />
        </div>
      </div>
    </main>
  );
}

