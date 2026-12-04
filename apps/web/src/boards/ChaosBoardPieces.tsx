import type { GuestKind, PieceKind, PieceOwner } from '@rok/rules/chaos';
import type { CSSProperties, ReactNode } from 'react';
import { FourPieceArt } from './FourPlayerBoard';
import { ARMY_COLORS, DEAD_COLOR } from './fourPlayerGeometry';
import { usePieces } from './pieces';

/** Body fill, outline and inner line colors of one army's pieces, matching the Chessnut set. */
interface Ink {
  body: string;
  line: string;
  detail: string;
}

export function inkOf(owner: PieceOwner): Ink {
  if (owner === 'white') return { body: '#fff', line: '#000', detail: '#000' };
  if (owner === 'black') return { body: '#000', line: '#000', detail: '#f2f2f2' };
  return { body: owner === 'grey' ? DEAD_COLOR : ARMY_COLORS[owner], line: '#000', detail: '#000' };
}

const SHADOW: CSSProperties = { display: 'block', width: '100%', height: '100%', filter: 'drop-shadow(0 2px 0 rgb(11 5 32 / 0.35))' };
const STROKE = { strokeWidth: 26, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

/** The Chessnut-style pedestal every guest stands on. */
function Base({ ink }: { ink: Ink }) {
  return (
    <path
      fill={ink.body}
      stroke={ink.line}
      {...STROKE}
      d="M190 700h420a30 30 0 0 0 30-30v-22a30 30 0 0 0-30-30H190a30 30 0 0 0-30 30v22a30 30 0 0 0 30 30z"
    />
  );
}

/** Guest pieces, drawn like the Chessnut set: thick outlines, flat fills, the same pedestal. */
const GUEST_ART: Record<GuestKind, (ink: Ink) => ReactNode> = {
  // Amazon: a knight's head wearing the queen's crown.
  a: (ink) => (
    <>
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M300 205l-14-85 58 50 46-70 46 70 58-50-14 85z" />
      <path
        fill={ink.body}
        stroke={ink.line}
        {...STROKE}
        d="M300 620c-6-70 22-118 70-160-40 12-86 26-120 18-40-10-50-46-30-78 36-58 92-110 140-150 8-26 26-42 44-48l12 34c80 18 150 92 168 200 14 82 6 136-4 184z"
      />
      <circle cx="330" cy="300" r="22" fill={ink.detail} />
      <path fill="none" stroke={ink.detail} {...STROKE} strokeWidth={18} d="M430 260c60 40 98 110 104 220" />
      <Base ink={ink} />
    </>
  ),
  // Cannon: a barrel on a big wheel.
  c: (ink) => (
    <>
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M250 440l380-250c30-20 66-8 80 22l16 34c14 32 0 66-32 78L310 560z" />
      <path fill="none" stroke={ink.detail} {...STROKE} strokeWidth={18} d="M590 230l46 80M480 300l38 70" />
      <circle cx="310" cy="480" r="138" fill={ink.body} stroke={ink.line} {...STROKE} />
      <circle cx="310" cy="480" r="32" fill={ink.detail} />
      <path fill="none" stroke={ink.detail} {...STROKE} strokeWidth={16} d="M310 368v224M198 480h224M231 401l158 158M389 401L231 559" />
      <Base ink={ink} />
    </>
  ),
  // Pac-Man: mouth open toward a pellet.
  w: (ink) => (
    <>
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M390 380L570 270A215 215 0 1 0 570 490z" />
      <circle cx="395" cy="270" r="28" fill={ink.detail} />
      <circle cx="640" cy="380" r="36" fill={ink.body} stroke={ink.line} {...STROKE} strokeWidth={20} />
      <Base ink={ink} />
    </>
  ),
  // Draughts man: a checker seen from the side.
  m: (ink) => (
    <>
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M140 400v170c0 56 116 100 260 100s260-44 260-100V400z" />
      <ellipse cx="400" cy="400" rx="260" ry="100" fill={ink.body} stroke={ink.line} {...STROKE} />
      <ellipse cx="400" cy="400" rx="165" ry="58" fill="none" stroke={ink.detail} {...STROKE} strokeWidth={18} />
      <path fill="none" stroke={ink.detail} {...STROKE} strokeWidth={14} d="M200 560v40M300 590v44M400 598v46M500 590v44M600 560v40" />
    </>
  ),
  // Draughts king: two checkers stacked under a crown.
  d: (ink) => (
    <>
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M160 520v90c0 44 108 78 240 78s240-34 240-78v-90z" />
      <ellipse cx="400" cy="520" rx="240" ry="78" fill={ink.body} stroke={ink.line} {...STROKE} />
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M160 400v90c0 44 108 78 240 78s240-34 240-78v-90z" />
      <ellipse cx="400" cy="400" rx="240" ry="78" fill={ink.body} stroke={ink.line} {...STROKE} />
      <path fill={ink.body} stroke={ink.line} {...STROKE} d="M300 400l-16-150 66 60 50-90 50 90 66-60-16 150z" />
      <circle cx="400" cy="345" r="20" fill={ink.detail} />
    </>
  ),
};

const isGuest = (kind: PieceKind): kind is GuestKind => Object.hasOwn(GUEST_ART, kind);

/** A guest piece in an army's colors, as an inline SVG so every army can have its own. */
export function GuestPieceArt({ kind, owner }: { kind: GuestKind; owner: PieceOwner }) {
  return (
    <svg viewBox="0 0 800 800" style={SHADOW} aria-hidden>
      {GUEST_ART[kind](inkOf(owner))}
    </svg>
  );
}

/**
 * Any Chaos piece: the picked set for standard pieces of White and Black, army-colored Chessnut
 * pieces on the cross, grey stones for knocked-out armies, and the guest art. `px` is the drawn size.
 */
export function ChaosPieceArt({ kind, owner, px }: { kind: PieceKind; owner: PieceOwner; px?: number }) {
  const pieces = usePieces(px);
  if (isGuest(kind)) return <GuestPieceArt kind={kind} owner={owner} />;
  if (owner === 'white' || owner === 'black') {
    return <span className="block size-full [&>*]:size-full">{pieces[`${owner === 'white' ? 'w' : 'b'}${kind.toUpperCase()}`]?.()}</span>;
  }
  return <FourPieceArt army={owner === 'grey' ? 'red' : owner} type={kind} live={owner !== 'grey'} px={px} />;
}
