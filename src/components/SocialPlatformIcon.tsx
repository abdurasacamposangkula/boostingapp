import type { ReactNode } from 'react';

interface SocialPlatformIconProps {
  platform: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const CORE_SOCIAL_PLATFORMS = [
  'All',
  'Instagram',
  'Facebook',
  'TikTok',
  'YouTube',
  'Twitter/X',
  'Telegram',
  'Shopee',
  'Threads',
  'Spotify',
  'Discord',
  'WhatsApp',
  'LinkedIn',
  'Snapchat',
  'Pinterest',
  'Twitch',
  'Reddit',
  'Other',
] as const;

export function normalizePlatformKey(raw: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s || s === 'all') return 'all';
  if (s === 'ig' || s.includes('insta')) return 'instagram';
  if (s === 'fb' || s.includes('faceb')) return 'facebook';
  if (s === 'tt' || s.includes('tiktok') || s.includes('tik tok')) return 'tiktok';
  if (s === 'yt' || s.includes('youtu')) return 'youtube';
  if (s === 'x' || s.includes('twitter') || s.includes('tweet')) return 'twitter';
  if (s === 'tg' || s.includes('teleg')) return 'telegram';
  if (s.includes('shopee')) return 'shopee';
  if (s.includes('thread')) return 'threads';
  if (s.includes('spotif')) return 'spotify';
  if (s.includes('discord')) return 'discord';
  if (s.includes('whatsapp') || s === 'wa') return 'whatsapp';
  if (s.includes('linked')) return 'linkedin';
  if (s.includes('snap')) return 'snapchat';
  if (s.includes('pinter')) return 'pinterest';
  if (s.includes('twitch')) return 'twitch';
  if (s.includes('reddit')) return 'reddit';
  if (s.includes('lazada')) return 'lazada';
  return 'other';
}

export function getShortPlatformLabel(platform: string): string {
  const key = normalizePlatformKey(platform);
  switch (key) {
    case 'all': return 'All Apps';
    case 'instagram': return 'Instagram';
    case 'facebook': return 'Facebook';
    case 'tiktok': return 'TikTok';
    case 'youtube': return 'YouTube';
    case 'twitter': return 'Twitter / X';
    case 'telegram': return 'Telegram';
    case 'shopee': return 'Shopee';
    case 'threads': return 'Threads';
    case 'spotify': return 'Spotify';
    case 'discord': return 'Discord';
    case 'whatsapp': return 'WhatsApp';
    case 'linkedin': return 'LinkedIn';
    case 'snapchat': return 'Snapchat';
    case 'pinterest': return 'Pinterest';
    case 'twitch': return 'Twitch';
    case 'reddit': return 'Reddit';
    case 'lazada': return 'Lazada';
    default: return platform || 'Other';
  }
}

export function SocialPlatformIcon({
  platform,
  size = 'md',
  className = '',
}: SocialPlatformIconProps) {
  const key = normalizePlatformKey(platform);
  const sizeClass =
    size === 'sm'
      ? 'h-6 w-6 rounded-[7px]'
      : size === 'lg'
        ? 'h-11 w-11 rounded-[14px]'
        : 'h-9 w-9 rounded-[11px]';
  const svgClass = size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  let bgClass = 'bg-gradient-to-br from-slate-500 to-slate-700 text-white';
  let glyph: ReactNode = (
    <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </svg>
  );

  switch (key) {
    case 'all':
      bgClass = 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" />
        </svg>
      );
      break;
    case 'instagram':
      bgClass = 'bg-gradient-to-tr from-[#FEDA75] via-[#D62976] to-[#4F5BD5] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1">
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.8" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
      break;
    case 'facebook':
      bgClass = 'bg-[#1877F2] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M13.6 21v-8.1h2.7l.4-3.2h-3.1V7.7c0-.9.3-1.6 1.6-1.6h1.7V3.3c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.2H7.4v3.2h2.8V21h3.4z" />
        </svg>
      );
      break;
    case 'tiktok':
      bgClass = 'bg-[#0B0B0F] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none">
          <path
            d="M14.2 4.5v9.8a3.2 3.2 0 1 1-2.5-3.1V8.4a6 6 0 1 0 5.3 5.9V9.1a7 7 0 0 0 3.7 1.1V7.4a4.2 4.2 0 0 1-3.7-2.9h-2.8z"
            fill="#25F4EE"
            transform="translate(-0.7, -0.5)"
          />
          <path
            d="M14.2 4.5v9.8a3.2 3.2 0 1 1-2.5-3.1V8.4a6 6 0 1 0 5.3 5.9V9.1a7 7 0 0 0 3.7 1.1V7.4a4.2 4.2 0 0 1-3.7-2.9h-2.8z"
            fill="#FE2C55"
            transform="translate(0.7, 0.5)"
          />
          <path
            d="M14.2 4.5v9.8a3.2 3.2 0 1 1-2.5-3.1V8.4a6 6 0 1 0 5.3 5.9V9.1a7 7 0 0 0 3.7 1.1V7.4a4.2 4.2 0 0 1-3.7-2.9h-2.8z"
            fill="#FFFFFF"
          />
        </svg>
      );
      break;
    case 'youtube':
      bgClass = 'bg-[#FF0000] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M9.75 15.3V8.7l6.2 3.3-6.2 3.3z" />
        </svg>
      );
      break;
    case 'twitter':
      bgClass = 'bg-[#0F1419] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M17.5 4h2.8l-6.1 7 7.2 9.5h-5.6l-4.4-5.7-5 5.7H3.6l6.5-7.4L3.2 4h5.8l4 5.2L17.5 4zm-1 14.8h1.5L8.2 5.6H6.5l10 13.2z" />
        </svg>
      );
      break;
    case 'telegram':
      bgClass = 'bg-[#229ED9] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M20.2 5.2 4.1 11.4c-1.1.4-1.1 1.1-.2 1.4l4.1 1.3 9.5-6c.5-.3.9-.1.5.2l-7.7 7-.3 4.1c.4 0 .6-.2.9-.4l2.1-2 4.3 3.2c.8.4 1.4.2 1.6-.7l2.9-13.6c.3-1.2-.5-1.7-1.6-1.2z" />
        </svg>
      );
      break;
    case 'shopee':
      bgClass = 'bg-[#EE4D2D] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6.5 9h11l-.9 10.5a1.5 1.5 0 0 1-1.5 1.4H8.9a1.5 1.5 0 0 1-1.5-1.4L6.5 9z" />
          <path d="M9.2 9V7.3a2.8 2.8 0 0 1 5.6 0V9" />
          <path d="M13.6 13.1c-.4-.4-.9-.6-1.6-.6-.9 0-1.5.4-1.5 1.1 0 .7.5 1 1.6 1.2 1 .2 1.6.6 1.6 1.4 0 .8-.7 1.3-1.8 1.3-.8 0-1.4-.3-1.8-.8" strokeLinecap="round" />
        </svg>
      );
      break;
    case 'threads':
      bgClass = 'bg-[#101010] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
          <path d="M15.8 11.4c-.3-2.4-1.6-3.7-3.8-3.7-1.4 0-2.5.6-3.1 1.6" />
          <path d="M15.8 11.6c1.8.8 2.7 2.2 2.7 3.9 0 2.9-2.5 4.8-6.4 4.8-4.1 0-6.8-2.6-6.8-8.1 0-5.4 2.8-8.5 7-8.5 3.2 0 5.4 1.6 6.2 4.3" />
          <path d="M15.8 11.6c0 2.6-1.4 4.3-3.5 4.3-1.6 0-2.8-.9-2.8-2.3 0-1.4 1.1-2.3 2.8-2.3 1.3 0 2.5.3 3.5.9" />
        </svg>
      );
      break;
    case 'spotify':
      bgClass = 'bg-[#1DB954] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M6.5 9.2c3.8-1 7.9-.7 11.4 1.2" />
          <path d="M7.6 12.8c3.1-.8 6.4-.5 9.2 1" />
          <path d="M8.8 16.2c2.3-.5 4.8-.3 6.9.8" />
        </svg>
      );
      break;
    case 'discord':
      bgClass = 'bg-[#5865F2] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M18.9 6.6A13.8 13.8 0 0 0 15.4 5.5l-.2.4a12.5 12.5 0 0 1 3.1 1.5 11.6 11.6 0 0 0-12.6 0A12.5 12.5 0 0 1 8.8 5.9l-.2-.4A13.8 13.8 0 0 0 5.1 6.6C3 9.7 2.4 12.7 2.7 15.7A14 14 0 0 0 7 17.9l.9-1.5c-.5-.2-1-.4-1.4-.7l.3-.3a10.4 10.4 0 0 0 10.4 0l.3.3c-.4.3-.9.5-1.4.7l.9 1.5a14 14 0 0 0 4.3-2.2c.4-3.4-.6-6.4-2.4-9.1zM9.2 14.1c-.8 0-1.5-.8-1.5-1.7s.6-1.7 1.5-1.7c.8 0 1.5.8 1.5 1.7s-.7 1.7-1.5 1.7zm5.6 0c-.8 0-1.5-.8-1.5-1.7s.6-1.7 1.5-1.7c.8 0 1.5.8 1.5 1.7s-.7 1.7-1.5 1.7z" />
        </svg>
      );
      break;
    case 'whatsapp':
      bgClass = 'bg-[#25D366] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 11.6a8 8 0 0 1-11.8 7l-4.2 1.2 1.2-4.1A8 8 0 1 1 20 11.6z" />
          <path d="M9.7 9.4c.2-.3.5-.3.7-.1l1 1.2c.2.2.2.5 0 .7l-.5.5a5 5 0 0 0 2.3 2.3l.5-.5c.2-.2.5-.2.7 0l1.2 1c.2.2.2.5-.1.7-.6.5-1.4.7-2.2.4a8.2 8.2 0 0 1-4-4c-.3-.8-.1-1.6.4-2.2z" />
        </svg>
      );
      break;
    case 'linkedin':
      bgClass = 'bg-[#0A66C2] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <circle cx="7" cy="7.2" r="1.6" />
          <rect x="5.5" y="10" width="3" height="8.5" rx="0.5" />
          <path d="M11 10h2.8v1.3c.5-.8 1.5-1.5 2.9-1.5 2.2 0 3.3 1.4 3.3 3.9v4.8h-3v-4.3c0-1.1-.4-1.8-1.4-1.8-1 0-1.6.7-1.6 1.8v4.3h-3V10z" />
        </svg>
      );
      break;
    case 'snapchat':
      bgClass = 'bg-[#FFFC00] text-[#111111] border border-black/10';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" stroke="#111111" strokeWidth="1.2">
          <path d="M12 4.3c-2.5 0-4.3 1.9-4.3 4.5 0 .8.1 1.6.2 2.2-.5.2-1 .1-1.3-.1-.3-.1-.6.1-.6.4 0 .4.5.7 1.3 1-.3.8-1.2 2-2.6 2.5-.3.1-.3.6 0 .8.6.3 1.5.5 1.8.8.2.3.1.8.5 1 .5.2 1.2-.1 2.2.2.8.2 1.7.9 2.8.9s2-.7 2.8-.9c1-.3 1.7 0 2.2-.2.4-.2.3-.7.5-1 .3-.3 1.2-.5 1.8-.8.3-.2.3-.7 0-.8-1.4-.5-2.3-1.7-2.6-2.5.8-.3 1.3-.6 1.3-1 0-.3-.3-.5-.6-.4-.3.2-.8.3-1.3.1.1-.6.2-1.4.2-2.2 0-2.6-1.8-4.5-4.3-4.5z" fill="#FFFFFF" />
        </svg>
      );
      break;
    case 'pinterest':
      bgClass = 'bg-[#E60023] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M12.2 4C7.9 4 5.5 6.9 5.5 9.9c0 1.4.8 3.2 2 3.7.2.1.3 0 .4-.2l.3-1.1c0-.1 0-.2-.1-.4-.4-.5-.7-1.3-.7-2.1 0-2 1.5-4 4.1-4 2.2 0 3.7 1.5 3.7 3.6 0 2.4-1.2 4.1-2.8 4.1-.9 0-1.5-.7-1.3-1.6.3-1 .7-2.1.7-2.9 0-.7-.4-1.2-1.1-1.2-.9 0-1.6.9-1.6 2.1 0 .8.3 1.3.3 1.3l-1.1 4.6c-.3 1.2 0 3 0 3.2 0 .1.2.1.2 0 .1-.1 1.4-1.8 1.9-3.4l.7-2.6c.4.7 1.4 1.3 2.5 1.3 3.3 0 5.6-3 5.6-6.8C19.2 6.8 16.3 4 12.2 4z" />
        </svg>
      );
      break;
    case 'twitch':
      bgClass = 'bg-[#9146FF] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M6.2 4 4.5 7.4v10.9h4V20l2.2-1.7h3l4.8-4.8V4H6.2zm10.6 8.7-2.5 2.5h-3.6l-2 1.6v-1.6H6.2V5.7h10.6v7zM14 8h1.6v4.3H14V8zm-3.6 0H12v4.3h-1.6V8z" />
        </svg>
      );
      break;
    case 'reddit':
      bgClass = 'bg-[#FF4500] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M18.9 12.2a1.6 1.6 0 0 0-2.7-1.1 7.7 7.7 0 0 0-3.8-1.2l.7-3.1 2.2.5a1.2 1.2 0 1 0 .2-.9l-2.6-.6a.5.5 0 0 0-.6.4l-.8 3.7a7.8 7.8 0 0 0-3.9 1.2 1.6 1.6 0 1 0-1.7 2.6v.4c0 2.5 2.8 4.6 6.2 4.6s6.2-2.1 6.2-4.6v-.4c.4-.3.6-.9.6-1.5zM9.6 14.3a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm5 2.4c-.7.7-2 .8-2.5.8s-1.8-.1-2.5-.8a.4.4 0 0 1 .6-.5c.4.4 1.3.5 1.9.5s1.5-.1 1.9-.5a.4.4 0 0 1 .6.5zm-.1-2.4a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" />
        </svg>
      );
      break;
    case 'lazada':
      bgClass = 'bg-[#0F146D] text-white';
      glyph = (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor">
          <path d="M12 18.8 5.2 14.6a1.5 1.5 0 0 1-.7-1.3V8.6l3.5-2.1a1.5 1.5 0 0 1 1.5 0L12 8.1l2.5-1.6a1.5 1.5 0 0 1 1.5 0l3.5 2.1v4.7a1.5 1.5 0 0 1-.7 1.3L12 18.8z" fill="#F57224" />
        </svg>
      );
      break;
    default:
      break;
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center shadow-sm ring-1 ring-black/10 dark:ring-white/15 ${sizeClass} ${bgClass} ${className}`}
      aria-hidden="true"
    >
      {glyph}
    </span>
  );
}
