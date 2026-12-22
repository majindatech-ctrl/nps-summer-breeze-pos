import React, { useEffect, useState } from 'react';
import { Utensils } from 'lucide-react';
import { MenuCategory } from '../types/pos';

interface ProductVisualProps {
  name: string;
  category: MenuCategory;
  imageUrl?: string;
  imageKey: string;
  available: boolean;
}

function DishIllustration({
  imageKey,
  category,
}: {
  imageKey: string;
  category: MenuCategory;
}) {
  const catLower = category.toLowerCase();

  if (imageKey === 'svg_chicken_burger' || imageKey === 'svg_jalapeno_burger' || catLower.includes('burger')) {
    const isSpicy = imageKey === 'svg_jalapeno_burger';
    return (
      <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="burgerBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F5EEDD" />
            <stop offset="100%" stopColor="#E6DCC3" />
          </linearGradient>
        </defs>
        <rect width="240" height="180" fill="url(#burgerBg)" />
        <ellipse cx="120" cy="144" rx="74" ry="14" fill="#D5C8AA" />
        <ellipse cx="120" cy="138" rx="68" ry="12" fill="#FFFFFF" stroke="#C9A227" strokeWidth="1.5" />
        <path d="M68 88 C68 48 172 48 172 88 Z" fill="#C9A227" stroke="#8C6D14" strokeWidth="2" />
        <circle cx="96" cy="68" r="2.2" fill="#F5EEDD" />
        <circle cx="118" cy="61" r="2.2" fill="#F5EEDD" />
        <circle cx="142" cy="70" r="2.2" fill="#F5EEDD" />
        <path d="M66 93 Q92 85 120 93 T174 93" fill="none" stroke="#0B3D2E" strokeWidth="7" strokeLinecap="round" />
        <rect
          x="68"
          y="99"
          width="104"
          height="16"
          rx="7"
          fill={isSpicy ? '#4A2511' : '#C97B2B'}
        />
        <path d="M80 99 L102 112 L122 99 L144 112 L162 99" fill="#F3C64E" />
        {isSpicy && (
          <>
            <circle cx="96" cy="96" r="5" fill="#15803D" />
            <circle cx="144" cy="96" r="5" fill="#15803D" />
          </>
        )}
        <rect x="72" y="117" width="96" height="15" rx="7" fill="#DFB943" stroke="#8C6D14" strokeWidth="1.8" />
      </svg>
    );
  }

  if (imageKey === 'svg_boerewors' || catLower.includes('braai')) {
    return (
      <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
        <rect width="240" height="180" fill="#F5EEDD" />
        <ellipse cx="120" cy="140" rx="78" ry="15" fill="#D5C8AA" />
        <rect x="52" y="64" width="136" height="72" rx="18" fill="#8C5832" stroke="#5A371E" strokeWidth="2.5" />
        <path
          d="M74 100 C74 78 166 78 166 100 C166 116 144 124 120 124 C92 124 78 112 86 98 C94 86 144 86 146 102 C148 114 104 116 104 102"
          fill="none"
          stroke="#4A2511"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <ellipse cx="152" cy="84" rx="22" ry="14" fill="#F3E5AB" stroke="#C9A227" strokeWidth="2" />
        <line x1="142" y1="78" x2="162" y2="90" stroke="#4A2511" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="142" y1="90" x2="162" y2="78" stroke="#4A2511" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (imageKey === 'svg_margherita' || imageKey === 'svg_braai_pizza' || catLower.includes('pizza')) {
    const isBraaiPizza = imageKey === 'svg_braai_pizza';
    return (
      <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
        <rect width="240" height="180" fill="#F5EEDD" />
        <circle cx="120" cy="92" r="62" fill="#FFFFFF" stroke="#D4C8AA" strokeWidth="2" />
        <circle cx="120" cy="92" r="50" fill="#C98A3A" stroke="#8C581E" strokeWidth="3" />
        <circle cx="120" cy="92" r="42" fill="#D94E28" />
        <circle cx="104" cy="78" r="12" fill="#FFFDF5" />
        <circle cx="136" cy="80" r="11" fill="#FFFDF5" />
        <circle cx="118" cy="108" r="12" fill="#FFFDF5" />
        <circle cx="140" cy="104" r="9" fill="#FFFDF5" />
        {isBraaiPizza ? (
          <>
            <rect x="96" y="88" width="14" height="8" rx="3" fill="#4A2511" transform="rotate(-15 103 92)" />
            <rect x="128" y="84" width="14" height="8" rx="3" fill="#4A2511" transform="rotate(20 135 88)" />
            <circle cx="114" cy="104" r="5" fill="#7C2D12" />
          </>
        ) : (
          <>
            <ellipse cx="106" cy="82" rx="6" ry="3.5" fill="#0B3D2E" transform="rotate(-25 106 82)" />
            <ellipse cx="134" cy="96" rx="6" ry="3.5" fill="#0B3D2E" transform="rotate(25 134 96)" />
            <ellipse cx="116" cy="112" rx="6" ry="3.5" fill="#0B3D2E" transform="rotate(10 116 112)" />
          </>
        )}
      </svg>
    );
  }

  if (imageKey === 'svg_flat_white') {
    return (
      <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
        <rect width="240" height="180" fill="#F5EEDD" />
        <ellipse cx="120" cy="128" rx="58" ry="15" fill="#FFFFFF" stroke="#C9A227" strokeWidth="2" />
        <path d="M84 72 L156 72 L146 122 C144 130 96 130 94 122 Z" fill="#FFFFFF" stroke="#0B3D2E" strokeWidth="2.5" />
        <path d="M154 80 C172 80 172 106 150 106" fill="none" stroke="#0B3D2E" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="120" cy="72" rx="36" ry="10" fill="#8C5832" />
        <path d="M120 66 C112 72 128 72 120 78" fill="none" stroke="#FFFDF8" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (imageKey === 'svg_rock_shandy' || catLower.includes('drink')) {
    return (
      <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
        <rect width="240" height="180" fill="#F5EEDD" />
        <path d="M90 40 L150 40 L142 146 C141 152 135 156 128 156 L112 156 C105 156 99 152 98 146 Z" fill="#FFFFFF" stroke="#0B3D2E" strokeWidth="2.5" />
        <path d="M95 66 L145 66 L138 144 C137 148 133 151 128 151 L112 151 C107 151 103 148 102 144 Z" fill="#F59E0B" opacity="0.9" />
        <circle cx="146" cy="48" r="14" fill="#C9A227" stroke="#0B3D2E" strokeWidth="2" />
        <line x1="130" y1="22" x2="118" y2="114" stroke="#0B3D2E" strokeWidth="4" strokeLinecap="round" />
        <circle cx="114" cy="94" r="3" fill="#FFF" />
        <circle cx="126" cy="112" r="3" fill="#FFF" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 240 180" className="w-full h-full" aria-hidden="true">
      <rect width="240" height="180" fill="#F5EEDD" />
      <circle cx="120" cy="92" r="56" fill="#FFFFFF" stroke="#C9A227" strokeWidth="2" />
      <circle cx="120" cy="92" r="42" fill="#0B3D2E" opacity="0.1" />
      <circle cx="120" cy="92" r="18" fill="#C9A227" />
    </svg>
  );
}

export const ProductVisual: React.FC<ProductVisualProps> = ({
  name,
  category,
  imageUrl,
  imageKey,
  available,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F5EEDD] border border-[#D9CEB4]">
      {imageUrl && !imgError ? (
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className={`h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03] ${
            available ? '' : 'grayscale opacity-55'
          }`}
        />
      ) : (
        <div className={`h-full w-full ${available ? '' : 'grayscale opacity-55'}`}>
          <DishIllustration imageKey={imageKey} category={category} />
        </div>
      )}

      {!available && (
        <div className="absolute inset-0 bg-[#072A1F]/70 flex items-center justify-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0B3D2E] border border-[#C9A227]/60 text-[#C9A227] text-xs font-semibold">
            <Utensils className="w-3.5 h-3.5" />
            Out of Stock
          </span>
        </div>
      )}
    </div>
  );
};
