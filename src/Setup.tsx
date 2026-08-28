import { useEffect, useRef, useState } from 'react';
import { fetchChapters, fetchRecitations } from './api/endpoints';
import { withWordTiming, reciterLabel } from './api/reciters';
import type { Chapter, Recitation } from './api/types';
import { allDesigns, type DesignEntry } from './designs';
import { importQsd, isImported, deleteImported } from './imported';
import { DEFAULT_DESIGN_SLUG, TRANSLATIONS, type Session } from './session';

/**
 * The picker: reciter, surah, design, translation.
 *
 * The mockup's "player setup" screen with real data behind it. Its other
 * screens — a TV home, a now-playing mock, the whole phone layout — are not
 * built: on this app the design itself is the now-playing screen, and there is
 * nothing for a home screen to hold that this one does not.
 *
 * Everything focusable carries `data-fz`, which is all `spatial.ts` needs;
 * navigation follows from the layout rather than from wiring here.
 */

interface Props {
  session: Session;
  onChange: (patch: Partial<Session>) => void;
  onStart: () => void;
}

export function Setup({ session, onChange, onStart }: Props) {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [reciters, setReciters] = useState<Recitation[]>([]);
  const [designs, setDesigns] = useState<DesignEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const startRef = useRef<HTMLButtonElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  /**
   * Reads a .qsd and selects it, so the viewer sees the result rather than
   * having to find their new design in the list.
   *
   * Failures are shown rather than thrown: a wrong file picked on a TV should
   * say so and leave everything else working.
   */
  async function doImport(file: File) {
    setImporting(true);
    setImportError(null);
    try {
      const rec = await importQsd(file);
      setDesigns(await allDesigns());
      onChange({ designSlug: rec.slug });
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'That design could not be imported.');
    } finally {
      setImporting(false);
    }
  }

  /** Removes an imported design, falling back to the first bundled one. */
  async function remove(slug: string) {
    await deleteImported(slug);
    const next = await allDesigns();
    setDesigns(next);
    if (session.designSlug === slug) onChange({ designSlug: next[0]?.slug ?? '' });
  }

  useEffect(() => {
    Promise.all([fetchChapters(), fetchRecitations(), allDesigns()])
      .then(([c, r, d]) => {
        setChapters(c);
        setReciters(withWordTiming(r));
        setDesigns(d);
        /*
         * A design must always be chosen. Prefer the named default over
         * whatever the manifest lists first, so adding a design cannot change
         * what a fresh install opens with.
         */
        if (!d.some((x) => x.slug === session.designSlug)) {
          const preferred = d.find((x) => x.slug === DEFAULT_DESIGN_SLUG);
          onChange({ designSlug: preferred?.slug ?? d[0]?.slug ?? '' });
        }
      })
      .catch((e: Error) => setError(e.message));
    // Once. `session` is deliberately not a dependency: this seeds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Focus lands on Start, so a viewer who wants their last session can just
  // press OK without navigating.
  useEffect(() => {
    if (chapters.length) startRef.current?.focus();
  }, [chapters.length]);

  if (error) {
    return (
      <div className="tv-msg">
        <b>The app's data is incomplete</b>
        <div>{error}</div>
      </div>
    );
  }
  if (!chapters.length) return <div className="tv-msg">Loading…</div>;

  const chapter = chapters.find((c) => c.id === session.chapterId);
  const reciter = reciters.find((r) => r.id === session.reciterId);
  const design = designs.find((d) => d.slug === session.designSlug);

  return (
    <div className="tv-setup">
      <div className="tv-head">
        <div>
          <h1>Player setup</h1>
          <p>Configure your recitation session</p>
        </div>
        <button ref={startRef} data-fz className="tv-start" onClick={onStart}>
          ▶ Start recitation
        </button>
      </div>

      <div className="tv-cols">
        <div className="tv-col">
          <div className="tv-col-head">1 · Reciter</div>
          <div className="tv-list">
            {reciters.map((r) => (
              <button
                key={r.id}
                data-fz
                className={`tv-tile${r.id === session.reciterId ? ' tv-tile--on' : ''}`}
                onClick={() => onChange({ reciterId: r.id })}
              >
                <div>
                  <div className="tv-tile-name">{reciterLabel(r, 'en')}</div>
                  <div className="tv-tile-meta">{r.style ?? 'Murattal'}</div>
                </div>
                <div className="tv-tile-ar">{r.translated_name?.name}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="tv-col">
          <div className="tv-col-head">2 · Surah</div>
          <div className="tv-list">
            {chapters.map((c) => (
              <button
                key={c.id}
                data-fz
                className={`tv-tile${c.id === session.chapterId ? ' tv-tile--on' : ''}`}
                onClick={() => onChange({ chapterId: c.id })}
              >
                <div className="tv-num">{c.id}</div>
                <div>
                  <div className="tv-tile-name">{c.name_simple}</div>
                  <div className="tv-tile-meta">{c.verses_count} ayahs</div>
                </div>
                <div className="tv-tile-ar">{c.name_arabic}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="tv-col">
          <div className="tv-col-head">3 · Design</div>
          <div className="tv-list">
            {designs.map((d) => (
              <button
                key={d.slug}
                data-fz
                className={`tv-tile${d.slug === session.designSlug ? ' tv-tile--on' : ''}`}
                onClick={() => onChange({ designSlug: d.slug })}
                /*
                 * Hold OK to remove an imported design. There is no context
                 * menu on a remote, and a delete that a viewer can hit by
                 * accident while browsing designs is worse than none.
                 */
                onContextMenu={(e) => {
                  if (!isImported(d.slug)) return;
                  e.preventDefault();
                  void remove(d.slug);
                }}
              >
                {/* Bundled designs ship a preview; an imported .qsd need not,
                    so a missing one falls back to the swatch gradient. */}
                {isImported(d.slug) ? (
                  <div className="tv-swatch" />
                ) : (
                  <img className="tv-swatch" src={`designs/${d.slug}/preview.jpg`} alt="" />
                )}
                <div>
                  <div className="tv-tile-name">{d.name}</div>
                  {isImported(d.slug) && <div className="tv-tile-meta">Imported</div>}
                </div>
              </button>
            ))}
          </div>

          {/*
            Importing a .qsd from the TV's own storage — a USB stick, or
            anything the file picker can reach.

            A real <input type="file"> rather than a Tauri dialog: the webview
            hands this to Android's document picker, which is the one file UI a
            TV remote can already drive.
          */}
          <input
            ref={fileRef}
            type="file"
            accept=".qsd,application/zip"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void doImport(f);
            }}
          />
          <button
            data-fz
            className="tv-import"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            {importing ? 'Importing…' : '+ Import design (.qsd)'}
          </button>
          {importError && <div className="tv-import-error">{importError}</div>}

          <div className="tv-col-head">Translation</div>
          <div className="tv-pills">
            <button
              data-fz
              className={`tv-pill${session.translationId === null ? ' tv-pill--on' : ''}`}
              onClick={() => onChange({ translationId: null })}
            >
              Off
            </button>
            {TRANSLATIONS.map((t) => (
              <button
                key={t.id}
                data-fz
                className={`tv-pill${session.translationId === t.id ? ' tv-pill--on' : ''}`}
                onClick={() => onChange({ translationId: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="tv-summary">
            Session: <b>{reciter ? reciterLabel(reciter, 'en') : '—'}</b> ·{' '}
            {chapter?.name_simple ?? '—'} · {design?.name ?? '—'}
          </div>
        </div>
      </div>
    </div>
  );
}
