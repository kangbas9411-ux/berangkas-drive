import React, { useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Code2,
  FileArchive,
  FileCode2,
  FileLock2,
  FileText,
  Film,
  Folder,
  Globe,
  Heart,
  Image as ImageIcon,
  KeyRound,
  Plus,
  Shield,
  Video,
} from 'lucide-react';
import { CardColorKey, VaultFileRecord, VaultMenuCardDef } from '../types/vault';
import imgFoto from '../assets/images/card_3d_foto_1795912908289.jpg';
import imgVideo from '../assets/images/card_3d_video_1795912908568.jpg';
import imgUrl from '../assets/images/card_3d_url_1795912908576.jpg';
import imgHtml from '../assets/images/card_3d_html_1795912909433.jpg';
import imgDataPribadi from '../assets/images/card_3d_data_pribadi_1795912909354.jpg';
import imgTambahKartu from '../assets/images/card_3d_tambah_kartu_1795912909957.jpg';

export interface SolidCardTheme {
  bg: string;
  bgHover: string;
  baseShadow: string;
  innerBorder: string;
  accentPanel: string;
  badgeBg: string;
}

export const SOLID_CARD_THEMES: Record<CardColorKey | 'indigo', SolidCardTheme> = {
  blue: {
    bg: 'bg-[#1D4ED8]',
    bgHover: 'hover:bg-[#1E40AF]',
    baseShadow:
      'shadow-[0_8px_0_#1E3A8A,0_16px_28px_-6px_rgba(29,78,216,0.45)] active:shadow-[0_3px_0_#1E3A8A,0_8px_16px_-4px_rgba(29,78,216,0.4)]',
    innerBorder: 'border border-blue-400/40',
    accentPanel: 'bg-[#1E40AF]',
    badgeBg: 'bg-[#172554]/60',
  },
  cyan: {
    bg: 'bg-[#0E7490]',
    bgHover: 'hover:bg-[#155E75]',
    baseShadow:
      'shadow-[0_8px_0_#164E63,0_16px_28px_-6px_rgba(14,116,144,0.45)] active:shadow-[0_3px_0_#164E63,0_8px_16px_-4px_rgba(14,116,144,0.4)]',
    innerBorder: 'border border-cyan-300/35',
    accentPanel: 'bg-[#155E75]',
    badgeBg: 'bg-[#083344]/60',
  },
  emerald: {
    bg: 'bg-[#047857]',
    bgHover: 'hover:bg-[#065F46]',
    baseShadow:
      'shadow-[0_8px_0_#064E3B,0_16px_28px_-6px_rgba(4,120,87,0.45)] active:shadow-[0_3px_0_#064E3B,0_8px_16px_-4px_rgba(4,120,87,0.4)]',
    innerBorder: 'border border-emerald-300/35',
    accentPanel: 'bg-[#065F46]',
    badgeBg: 'bg-[#022C22]/60',
  },
  amber: {
    bg: 'bg-[#B45309]',
    bgHover: 'hover:bg-[#92400E]',
    baseShadow:
      'shadow-[0_8px_0_#78350F,0_16px_28px_-6px_rgba(180,83,9,0.45)] active:shadow-[0_3px_0_#78350F,0_8px_16px_-4px_rgba(180,83,9,0.4)]',
    innerBorder: 'border border-amber-300/35',
    accentPanel: 'bg-[#92400E]',
    badgeBg: 'bg-[#451A03]/60',
  },
  rose: {
    bg: 'bg-[#BE123C]',
    bgHover: 'hover:bg-[#9F1239]',
    baseShadow:
      'shadow-[0_8px_0_#881337,0_16px_28px_-6px_rgba(190,18,60,0.45)] active:shadow-[0_3px_0_#881337,0_8px_16px_-4px_rgba(190,18,60,0.4)]',
    innerBorder: 'border border-rose-300/35',
    accentPanel: 'bg-[#9F1239]',
    badgeBg: 'bg-[#4C0519]/60',
  },
  slate: {
    bg: 'bg-[#334155]',
    bgHover: 'hover:bg-[#1E293B]',
    baseShadow:
      'shadow-[0_8px_0_#0F172A,0_16px_28px_-6px_rgba(15,23,42,0.45)] active:shadow-[0_3px_0_#0F172A,0_8px_16px_-4px_rgba(15,23,42,0.4)]',
    innerBorder: 'border border-slate-400/35',
    accentPanel: 'bg-[#1E293B]',
    badgeBg: 'bg-[#0F172A]/65',
  },
  indigo: {
    bg: 'bg-[#3730A3]',
    bgHover: 'hover:bg-[#312E81]',
    baseShadow:
      'shadow-[0_8px_0_#1E1B4B,0_16px_28px_-6px_rgba(55,48,163,0.45)] active:shadow-[0_3px_0_#1E1B4B,0_8px_16px_-4px_rgba(55,48,163,0.4)]',
    innerBorder: 'border border-indigo-300/40',
    accentPanel: 'bg-[#312E81]',
    badgeBg: 'bg-[#1E1B4B]/65',
  },
};

const BUILTIN_CARD_ART: Record<string, { src: string; alt: string }> = {
  foto: {
    src: imgFoto,
    alt: 'Ikon 3D kamera dan kartu foto untuk kartu Foto',
  },
  video: {
    src: imgVideo,
    alt: 'Ikon 3D clapperboard dan prisma putar untuk kartu Video',
  },
  url: {
    src: imgUrl,
    alt: 'Ikon 3D bola dunia dan rantai tautan untuk kartu URL',
  },
  html: {
    src: imgHtml,
    alt: 'Ikon 3D jendela kode dan tanda kurung sudut untuk kartu HTML',
  },
  data_pribadi: {
    src: imgDataPribadi,
    alt: 'Ikon 3D gembok titanium dan kartu identitas untuk kartu Data Pribadi',
  },
  tambah_kartu: {
    src: imgTambahKartu,
    alt: 'Ikon 3D kubus folder brankas dan simbol tambah untuk Tambah Kartu Baru',
  },
};

function FallbackGlyph({ icon, className = 'w-7 h-7' }: { icon: VaultMenuCardDef['icon'] | 'add'; className?: string }) {
  switch (icon) {
    case 'photo':
      return <ImageIcon className={className} />;
    case 'video':
      return <Video className={className} />;
    case 'url':
      return <Globe className={className} />;
    case 'html':
      return <FileCode2 className={className} />;
    case 'personal':
      return <FileLock2 className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'file':
      return <FileText className={className} />;
    case 'bookmark':
      return <Bookmark className={className} />;
    case 'key':
      return <KeyRound className={className} />;
    case 'add':
      return <Plus className={className} />;
    default:
      return <Folder className={className} />;
  }
}

interface Card3DIconProps {
  cardId: string;
  icon: VaultMenuCardDef['icon'] | 'add';
  color: CardColorKey | 'indigo';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'responsive';
}

export const Card3DIcon: React.FC<Card3DIconProps> = ({
  cardId,
  icon,
  color,
  size = 'lg',
}) => {
  const [failed, setFailed] = useState(false);
  const art = BUILTIN_CARD_ART[cardId];
  const theme = SOLID_CARD_THEMES[color];

  const boxSize =
    size === 'xs'
      ? 'w-7 h-7 rounded-lg'
      : size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'md'
      ? 'w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl'
      : size === 'responsive'
      ? 'w-11 h-11 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl'
      : 'w-20 h-20 rounded-2xl';

  if (art && !failed) {
    return (
      <div
        className={`${boxSize} relative overflow-hidden shrink-0 ${theme.accentPanel} border border-white/25 shadow-[0_4px_10px_rgba(0,0,0,0.24),inset_0_1px_1px_rgba(255,255,255,0.35)]`}
      >
        <img
          src={art.src}
          alt={art.alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxSize} relative shrink-0 flex items-center justify-center text-white ${theme.accentPanel} border border-white/30 shadow-[0_4px_0_rgba(0,0,0,0.25),0_8px_14px_rgba(0,0,0,0.24),inset_0_1px_1px_rgba(255,255,255,0.35)]`}
    >
      <div className="absolute inset-x-1 top-0.5 h-1 rounded-full bg-white/20 pointer-events-none" />
      <FallbackGlyph
        icon={icon}
        className={
          size === 'xs'
            ? 'w-3.5 h-3.5'
            : size === 'sm'
            ? 'w-4 h-4'
            : size === 'md'
            ? 'w-6 h-6 sm:w-7 sm:h-7'
            : size === 'responsive'
            ? 'w-5 h-5 sm:w-9 sm:h-9'
            : 'w-9 h-9'
        }
      />
    </div>
  );
};

export const FileExplorer3DTileIcon: React.FC<{ file: VaultFileRecord }> = ({ file }) => {
  let bgClass = 'bg-[#334155]';
  let shadowClass = 'shadow-[0_3px_0_#0F172A,0_6px_12px_rgba(15,23,42,0.28)]';
  let iconEl = <FileText className="w-5 h-5 text-white drop-shadow" />;
  let extLabel = 'FILE';

  const extMatch = file.originalName.match(/\.([a-zA-Z0-9]{1,6})$/);
  if (extMatch) {
    extLabel = extMatch[1].toUpperCase();
  }

  if (file.entryKind === 'url') {
    bgClass = 'bg-[#047857]';
    shadowClass = 'shadow-[0_3px_0_#064E3B,0_6px_12px_rgba(4,120,87,0.3)]';
    iconEl = <Globe className="w-5 h-5 text-white drop-shadow" />;
    extLabel = 'URL';
  } else if (file.entryKind === 'html' || file.mimeType === 'text/html') {
    bgClass = 'bg-[#B45309]';
    shadowClass = 'shadow-[0_3px_0_#78350F,0_6px_12px_rgba(180,83,9,0.3)]';
    iconEl = <FileCode2 className="w-5 h-5 text-white drop-shadow" />;
    extLabel = 'HTML';
  } else if (file.entryKind === 'note') {
    bgClass = 'bg-[#BE123C]';
    shadowClass = 'shadow-[0_3px_0_#881337,0_6px_12px_rgba(190,18,60,0.3)]';
    iconEl = <FileLock2 className="w-5 h-5 text-white drop-shadow" />;
    extLabel = 'DATA';
  } else if (file.category === 'gambar') {
    bgClass = 'bg-[#1D4ED8]';
    shadowClass = 'shadow-[0_3px_0_#1E3A8A,0_6px_12px_rgba(29,78,216,0.3)]';
    iconEl = <ImageIcon className="w-5 h-5 text-white drop-shadow" />;
    if (extLabel === 'FILE') extLabel = 'IMG';
  } else if (file.category === 'media') {
    bgClass = 'bg-[#0E7490]';
    shadowClass = 'shadow-[0_3px_0_#164E63,0_6px_12px_rgba(14,116,144,0.3)]';
    iconEl = <Film className="w-5 h-5 text-white drop-shadow" />;
    if (extLabel === 'FILE') extLabel = 'VID';
  } else if (file.category === 'arsip') {
    bgClass = 'bg-[#B45309]';
    shadowClass = 'shadow-[0_3px_0_#78350F,0_6px_12px_rgba(180,83,9,0.3)]';
    iconEl = <FileArchive className="w-5 h-5 text-white drop-shadow" />;
  }

  return (
    <div
      className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl ${bgClass} ${shadowClass} border border-white/25 flex flex-col items-center justify-center transition-transform duration-150 group-hover:-translate-y-0.5`}
    >
      <div className="absolute inset-x-1.5 top-1 h-1 rounded-full bg-white/25 pointer-events-none" />
      {iconEl}
      <span className="mt-0.5 px-1 py-px rounded bg-black/30 font-mono text-[8px] font-bold tracking-wider text-white leading-none">
        {extLabel}
      </span>
    </div>
  );
};
