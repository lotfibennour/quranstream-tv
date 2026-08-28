import { useEffect, useState } from 'react';
import { allDesigns, type DesignEntry } from '../designs';
import { isImported } from '../imported';

/**
 * The grid of designs to choose between.
 *
 * Its own component because it belongs to the DESIGN tab now — choosing a
 * design and editing it are one activity — while the list itself is the same
 * one the setup screen used to show. Splitting it out was the alternative to
 * copying the markup into a second place, where the two would drift.
 */

interface Props {
  /** The slug currently selected. */
  selected: string;
  onSelect: (slug: string) => void;
}

export function DesignPicker({ selected, onSelect }: Props) {
  const [designs, setDesigns] = useState<DesignEntry[]>([]);

  useEffect(() => {
    allDesigns()
      .then(setDesigns)
      .catch(() => {
        /* An empty grid is better than taking the tab down; the design in use
           still plays, it just cannot be swapped. */
      });
  }, []);

  return (
    <div className="ph-grid">
      {designs.map((d) => (
        <button
          key={d.slug}
          className={`ph-card${d.slug === selected ? ' ph-card--on' : ''}`}
          onClick={() => onSelect(d.slug)}
        >
          {/* An imported design carries no preview image, so it gets the
              plain swatch rather than a broken <img>. */}
          {isImported(d.slug) ? (
            <span className="ph-swatch" />
          ) : (
            <img className="ph-swatch" src={`designs/${d.slug}/preview.jpg`} alt="" />
          )}
          <span className="ph-card-name">{d.name}</span>
          {isImported(d.slug) && <span className="ph-card-meta">Imported</span>}
        </button>
      ))}
    </div>
  );
}
