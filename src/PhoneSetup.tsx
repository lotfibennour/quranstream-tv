import { useEffect, useState } from 'react';
import { fetchChapters, fetchRecitations } from './api/endpoints';
import { withWordTiming, reciterLabel } from './api/reciters';
import type { Chapter, Recitation } from './api/types';
import { allDesigns, type DesignEntry } from './designs';
import { DEFAULT_DESIGN_SLUG, TRANSLATIONS, type Session } from './session';
import { LANGS, OFFERED_LANGS, setLang, useLang, useT } from './i18n';
import './phone.css';

/**
 * The setup screen as the phone mockup draws it: one scrolling column of
 * numbered steps under a title bar, with Start pinned to the bottom.
 *
 * The TV screen's three side-by-side columns do not fit a phone, so this is a
 * separate component rather than a branch inside `Setup` — the two disagree on
 * layout, not on data. Everything behind them is shared: same `useSession`,
 * same endpoints, same design list and .qsd import.
 *
 * No `data-fz` anywhere. Focus here is the browser's own, driven by touch;
 * `spatial.ts` is a remote-control concern and `App` does not bind arrow keys
 * when this is showing.
 *
 * The mockup calls step 3 "Template" and shows three swatches. In this app
 * that concept is a design, which is also what a .qsd imports, so the label
 * follows the app rather than the mockup. The mockup has no translation row
 * and no import button; both are kept, because dropping working features to
 * match a drawing is not a phone layout, it is a regression.
 */

interface Props {
  session: Session;
  onChange: (patch: Partial<Session>) => void;
  onStart: () => void;
}

export function PhoneSetup({ session, onChange, onStart }: Props) {
  const t = useT();
  const lang = useLang();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [reciters, setReciters] = useState<Recitation[]>([]);
  /*
   * Loaded but never rendered: the grid moved to the Design tab. This is kept
   * only to seed a valid `designSlug` when the stored one is not in the build
   * — without it the player would open a design that is not there.
   */
  const [, setDesigns] = useState<DesignEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  /*
   * Import is parked while the designer edits the selected design directly —
   * see the commented-out block in the render below. The state and the two
   * handlers it needs are kept here, commented, so restoring the feature is
   * uncommenting rather than rewriting.
   *
   * const fileRef = useRef<HTMLInputElement | null>(null);
   * const [importing, setImporting] = useState(false);
   * const [importError, setImportError] = useState<string | null>(null);
   *
   * async function doImport(file: File) { ... importQsd, then select it ... }
   * async function remove(slug: string) { ... deleteImported, then reselect ... }
   */

  useEffect(() => {
    Promise.all([fetchChapters(), fetchRecitations(), allDesigns()])
      .then(([c, r, d]) => {
        setChapters(c);
        setReciters(withWordTiming(r));
        setDesigns(d);
        if (!d.some((x) => x.slug === session.designSlug)) {
          const preferred = d.find((x) => x.slug === DEFAULT_DESIGN_SLUG);
          onChange({ designSlug: preferred?.slug ?? d[0]?.slug ?? '' });
        }
      })
      .catch((e: Error) => setError(e.message));
    // Once. `session` is deliberately not a dependency: this seeds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <div className="ph-msg">
        <b>{t('setup.incomplete')}</b>
        <div>{error}</div>
      </div>
    );
  }
  if (!chapters.length) return <div className="ph-msg">{t('setup.loading')}</div>;

  /** The chosen surah, for the ayah picker's upper bound. */
  const chosenChapter = chapters.find((c) => c.id === session.chapterId);

  return (
    <div className="ph-setup">
      <div className="ph-scroll">
        {/* Inside the scroller, so it scrolls away rather than holding a strip
            of the screen for the whole list. */}
        <header className="ph-head">
          <h1>{t('app.name')}</h1>
          {/*
            The interface language, beside the app name.
            
            A compact row rather than a select: there are four, they are short,
            and each is written in its own script — which is how someone finds
            theirs without reading a list in a language they do not have.
          */}
          <div className="ph-langs" role="group" aria-label={t('setup.language')}>
            {OFFERED_LANGS.map((l) => (
              <button
                key={l}
                className={`ph-lang${l === lang ? ' ph-lang--on' : ''}`}
                aria-current={l === lang ? 'true' : undefined}
                onClick={() => setLang(l)}
              >
                {LANGS[l]}
              </button>
            ))}
          </div>
        </header>

        <div className="ph-step">{t('setup.reciter')}</div>
        {/* A rail rather than a list: reciters are few and short-named, and
            the mockup spends the vertical room on surahs instead. */}
        <div className="ph-rail">
          {reciters.map((r) => (
            <button
              key={r.id}
              className={`ph-chip${r.id === session.reciterId ? ' ph-chip--on' : ''}`}
              onClick={() => onChange({ reciterId: r.id })}
            >
              <span className="ph-chip-av" />
              <span>
                <span className="ph-chip-name">{reciterLabel(r, 'en')}</span>
                <span className="ph-chip-meta">{r.style ?? 'Murattal'}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="ph-step">{t('setup.surah')}</div>
        <div className="ph-list">
          {chapters.map((c) => (
            <button
              key={c.id}
              className={`ph-row${c.id === session.chapterId ? ' ph-row--on' : ''}`}
              /* A new surah starts at its beginning: a verse number means
                 nothing across two surahs, and carrying one over would open
                 Al-Baqarah at verse 200 because that is where the last was. */
              onClick={() => onChange({ chapterId: c.id, startAyah: 1 })}
            >
              <span className="ph-row-l">
                <span className="ph-num">{c.id}</span>
                <span>
                  <span className="ph-row-name">{c.name_simple}</span>
                  <span className="ph-row-meta">{t('setup.ayahs', { n: c.verses_count })}</span>
                </span>
              </span>
              <span className="ph-row-ar" dir="rtl">
                {c.name_arabic}
              </span>
            </button>
          ))}
        </div>

        {/*
          Where to begin.
          
          Under the surah list rather than beside it: it depends on which surah
          is chosen, and it is the less common choice — most sittings start at
          the beginning, which is what it resets to on every change of surah.
        */}
        {chosenChapter && chosenChapter.verses_count > 1 && (
          <>
            <div className="ph-step">{t('setup.startAt')}</div>
            <div className="ph-ayah">
              <button
                className="ph-ayah-btn"
                aria-label={t('setup.ayahPrev')}
                disabled={session.startAyah <= 1}
                onClick={() => onChange({ startAyah: session.startAyah - 1 })}
              >
                −
              </button>

              {/*
                A number field as well as the steppers: reaching verse 200 of
                Al-Baqarah one tap at a time is not a thing anyone would do.
              */}
              <input
                className="ph-ayah-num"
                type="number"
                inputMode="numeric"
                min={1}
                max={chosenChapter.verses_count}
                value={session.startAyah}
                aria-label={t('setup.startAt')}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isFinite(n)) return;
                  // Clamped here rather than trusted: the field accepts any
                  // number typed into it, including one past the last verse.
                  onChange({
                    startAyah: Math.min(Math.max(1, Math.floor(n)), chosenChapter.verses_count),
                  });
                }}
              />

              <button
                className="ph-ayah-btn"
                aria-label={t('setup.ayahNext')}
                disabled={session.startAyah >= chosenChapter.verses_count}
                onClick={() => onChange({ startAyah: session.startAyah + 1 })}
              >
                +
              </button>

              <span className="ph-ayah-of">
                {t('setup.ayahOf', { n: chosenChapter.verses_count })}
              </span>

              {session.startAyah > 1 && (
                <button className="ph-ayah-reset" onClick={() => onChange({ startAyah: 1 })}>
                  {t('setup.ayahReset')}
                </button>
              )}
            </div>
          </>
        )}

        {/*
          Choosing a design lives on the DESIGN tab now, beside the editor —
          picking one and adjusting it are the same activity, and splitting
          them across two screens made the picker feel like setup and the
          editor like somewhere else entirely.

          Import is parked, not deleted: `importQsd`, the IndexedDB store and
          Play's handling of an imported slug are all still in place.
        */}

        <div className="ph-step">{t('setup.translation')}</div>
        <div className="ph-pills">
          <button
            className={`ph-pill${session.translationId === null ? ' ph-pill--on' : ''}`}
            onClick={() => onChange({ translationId: null })}
          >
            {t('setup.off')}
          </button>
          {TRANSLATIONS.map((t) => (
            <button
              key={t.id}
              className={`ph-pill${session.translationId === t.id ? ' ph-pill--on' : ''}`}
              onClick={() => onChange({ translationId: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="ph-foot">
        <button className="ph-start" onClick={onStart}>
          {t('setup.start')}
        </button>
      </div>
    </div>
  );
}
