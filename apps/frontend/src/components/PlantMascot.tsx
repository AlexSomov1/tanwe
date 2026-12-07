import { useId } from "react";
import stage0 from "@/assets/mascot/stage0-seed.png";
import stage1 from "@/assets/mascot/stage1-sprout.png";
import stage2 from "@/assets/mascot/stage2-shoot.png";
import stage3 from "@/assets/mascot/stage3-bush.png";
import stage4 from "@/assets/mascot/stage4-bloom.png";

const STAGE_IMAGES = [stage0, stage1, stage2, stage3, stage4] as const;
const STAGE_LABELS = ["Стадия 1", "Стадия 2", "Стадия 3", "Стадия 4", "Стадия 5"] as const;

export interface PlantMascotProps {
  /** 0-4. Growth stages are deliberately unnamed in the UI — see the design notes. */
  stage: 0 | 1 | 2 | 3 | 4;
  /** Square box side, px. */
  size?: number;
  /** Disable the image shadow for small previews on the growth path. */
  shadow?: boolean;
  /**
   * True for a not-yet-reached stage: renders as a flat dark-slate
   * silhouette (real shape, no color/detail) with a "?" overlay, so the
   * next character stays a surprise. Same technique as the design canvas's
   * PlantMascot.dc.html — an SVG feColorMatrix filter forces every pixel to
   * one flat color while keeping the source PNG's alpha shape.
   */
  locked?: boolean;
}

export function PlantMascot({ stage, size = 150, shadow = true, locked = false }: PlantMascotProps) {
  // useId()'s raw value contains colons, which are unreliable inside a CSS
  // url(#...) reference in some browsers — strip them for the filter id.
  const filterId = `locked-${useId().replace(/:/g, "")}`;

  return (
    <div className="inline-flex flex-col items-center justify-center">
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id={filterId}>
            {/* Flat dark-slate fill (~#35353e), matches the app's border-strong
                tone — chosen for contrast against both themes' backgrounds. */}
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0.208  0 0 0 0 0.208  0 0 0 0 0.243  0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>

      <div className="relative" style={{ width: size, height: size }}>
        <div
          className="flex h-full w-full items-center justify-center"
          style={locked ? { filter: `url(#${filterId})`, opacity: 0.92 } : undefined}
        >
          <img
            src={STAGE_IMAGES[stage]}
            alt={STAGE_LABELS[stage]}
            className="max-h-full max-w-full w-auto object-contain"
            style={shadow ? { filter: "drop-shadow(0 10px 12px rgba(0,0,0,0.4))" } : undefined}
          />
        </div>
        {locked && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              className="font-display font-bold text-ink-muted"
              style={{ fontSize: Math.round(size * 0.4) }}
            >
              ?
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
