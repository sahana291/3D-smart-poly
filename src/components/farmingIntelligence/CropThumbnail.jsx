import React, { useState } from 'react';

const CATEGORY_PALETTE = {
  Vegetables: { sky: '#EDF7EC', hill1: '#CBE3C4', hill2: '#9EC594', accent: '#22864B' },
  Fruits: { sky: '#FEF3EB', hill1: '#F7D8C2', hill2: '#EBBA97', accent: '#C85E2B' },
  Herbs: { sky: '#ECF7F1', hill1: '#C5E3D2', hill2: '#97CCB0', accent: '#1F7A52' },
  Flowers: { sky: '#FDF0F4', hill1: '#F3CADA', hill2: '#E1A0BA', accent: '#B6466F' },
  'Cereals and Millets': { sky: '#FAF5E8', hill1: '#ECE0BA', hill2: '#D9C487', accent: '#9B7523' },
  'Commercial Crops': { sky: '#F2F5EC', hill1: '#D6E0C6', hill2: '#B6C99B', accent: '#5A7336' },
  Custom: { sky: '#F2F5EE', hill1: '#D6DFCD', hill2: '#B5C5A7', accent: '#3D5E3C' },
};

function CategoryBotanicalMark({ category, accent }) {
  switch (category) {
    case 'Fruits':
      return (
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 6c2-3 5-3 6-2-1 2-3 3-6 2Z" />
          <path d="M12 6c-3.5 0-6 2.6-6 6.2 0 4 2.5 7.3 6 7.3s6-3.3 6-7.3C18 8.6 15.5 6 12 6Z" />
        </svg>
      );
    case 'Flowers':
      return (
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="11" r="2.2" />
          <path d="M12 4.5a2.3 2.3 0 0 1 2.2 3.1 2.3 2.3 0 0 1 3.2 2.4 2.3 2.3 0 0 1-1.9 3.2 2.3 2.3 0 0 1-3.5 1.8 2.3 2.3 0 0 1-3.5-1.8 2.3 2.3 0 0 1-1.9-3.2 2.3 2.3 0 0 1 3.2-2.4A2.3 2.3 0 0 1 12 4.5Z" />
          <path d="M12 15v5" />
        </svg>
      );
    case 'Cereals and Millets':
      return (
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20V5" />
          <path d="M12 9c-2.5 0-4-1.5-4-3.5 2 0 4 1.5 4 3.5Z" />
          <path d="M12 9c2.5 0 4-1.5 4-3.5-2 0-4 1.5-4 3.5Z" />
          <path d="M12 14c-2.5 0-4-1.5-4-3.5 2 0 4 1.5 4 3.5Z" />
          <path d="M12 14c2.5 0 4-1.5 4-3.5-2 0-4 1.5-4 3.5Z" />
        </svg>
      );
    default:
      return (
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
  }
}

export default function CropThumbnail({ crop, className = 'afi-crop-img', variant = 'card' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const hasPhoto = Boolean(crop?.photoUrl) && !imgFailed;
  const palette = CATEGORY_PALETTE[crop?.category] || CATEGORY_PALETTE.Custom;

  if (hasPhoto) {
    return (
      <img
        src={crop.photoUrl}
        alt={crop.name}
        className={className}
        loading="lazy"
        onError={() => setImgFailed(true)}
      />
    );
  }

  return (
    <div
      className={`afi-botanical-thumb is-${variant} ${className}`}
      style={{
        backgroundColor: palette.sky,
        borderColor: palette.hill1,
        color: palette.accent,
        position: 'relative',
        overflow: 'hidden',
      }}
      role="img"
      aria-label={`${crop?.name || 'Crop'} botanical card`}
    >
      <svg
        viewBox="0 0 240 150"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <circle cx="192" cy="34" r="18" fill="#FFFFFF" fillOpacity="0.65" />
        <path d="M0 105 Q 70 72 150 98 T 240 92 L 240 150 L 0 150 Z" fill={palette.hill1} fillOpacity="0.7" />
        <path d="M0 122 Q 95 96 180 116 T 240 112 L 240 150 L 0 150 Z" fill={palette.hill2} fillOpacity="0.55" />
      </svg>
      <span
        className="afi-botanical-mark"
        aria-hidden="true"
        style={{ position: 'relative', zIndex: 1, display: 'inline-flex' }}
      >
        <CategoryBotanicalMark category={crop?.category} accent={palette.accent} />
      </span>
      {variant !== 'mini' && (
        <span
          className="afi-botanical-cat"
          style={{
            position: 'relative',
            zIndex: 1,
            backgroundColor: 'rgba(255,255,255,0.88)',
            padding: '3px 9px',
            borderRadius: '999px',
          }}
        >
          {crop?.shortName || crop?.category || 'Crop'}
        </span>
      )}
    </div>
  );
}
