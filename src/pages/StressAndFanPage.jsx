import React from 'react';
import PlantStressMonitor from '../components/PlantStressMonitor';
import PredictiveFanControl from '../components/PredictiveFanControl';
import { useLanguage } from '../i18n/LanguageContext';

export default function StressAndFanPage({ telemetry, crop = 'tulsi' }) {
  const { t } = useLanguage();
  const activeCrop = crop === 'rose' ? 'rose' : 'tulsi';

  return (
    <main className="canopy-subpage" aria-label={t('stress.pageHeading')}>
      <div className="sp-container">
        <div className="canopy-page-head">
          <div>
            <span className="sp-eyebrow">
              {activeCrop === 'rose' ? t('stress.roseEyebrow') : t('stress.tulsiEyebrow')}
            </span>
            <h1 className="canopy-sub-h1">{t('stress.pageHeading')}</h1>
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

