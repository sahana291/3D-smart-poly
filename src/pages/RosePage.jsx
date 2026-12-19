import React from 'react';
import RoseGreenhouse3D from '../components/rose/RoseGreenhouse3D';

export default function RosePage({ telemetry, onOpenAnalytics }) {
  return (
    <RoseGreenhouse3D telemetry={telemetry} onOpenAnalytics={onOpenAnalytics} />
  );
}
