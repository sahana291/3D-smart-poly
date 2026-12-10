import React from 'react';
import RoseGreenhouse3D from '../components/rose/RoseGreenhouse3D';
import RoseSections from '../components/rose/RoseSections';

export default function RosePage({ telemetry }) {
  return (
    <>
      <RoseGreenhouse3D telemetry={telemetry} />
      <RoseSections telemetry={telemetry} />
    </>
  );
}
