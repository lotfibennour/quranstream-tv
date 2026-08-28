import { useEffect, useRef, useState } from 'react';
import {
  BACKGROUND_MOTIONS,
  BUILTIN_FONTS,
  isStillBackground,
  stackingOrder,
  type BoxStyle,
  type ElementId,
} from './design/design';
import { applyPreset, PRESETS } from './design/presets';
import { DesignEditStage, type Selection } from './components/DesignEditStage';
import { useDesignFonts } from './components/DesignDisplay';
import { DesignPicker } from './components/DesignPicker';
import type { Session } from './session';
import { useT, type TKey } from './i18n';
import { useEditor } from './useEditor';
import { writeQsd } from './qsd';
import './designer.css';

/**
 * The designer, as a phone shows it.
 *
 * Edits the design the session is set to play, in place: there is no separate
 * "designs I made" list, because the thing anyone actually wants to change is
 * the one they are about to watch. The edit is an overlay in IndexedDB (see
 * `edited.ts`), so the APK's bundled design stays intact and "Revert" is a
 * delete rather than a re-import.
 *
 * The desktop designer's three columns do not fit a phone, so the layout is
 * the canvas above and one sheet of controls below — the same split
 * `PhoneSetup` makes against `Setup`. Everything behind them is shared: the
 * same `Design` model, the same panel styling, the same stacking order.
 *
 * Two desktop controls are deliberately absent. There is no "actual size"
 * toggle — a phone cannot show 1920 pixels at 1:1, so the option would be a
 * checkbox that does nothing. And there is no preview capture: that uploads a
 * still to a server this app does not have.
 */

interface Props {
  /** The slug the session plays, and therefore the one being edited. */
  slug: string;
  /** Read for the translation setting, and to switch the chosen design. */
  session: Session;
  onChange: (patch: Partial<Session>) => void;
}

/** The sheet's tabs. Fewer than the desktop panel's sections, same contents. */
type Tab = 'presets' | 'layers' | 'style' | 'background';

/** Tab labels, so the nav below is a map rather than a chain of ternaries. */
const TAB_LABELS: Record<Tab, TKey> = {
  presets: 'dz.presets',
  layers: 'dz.layers',
  style: 'dz.style',
  background: 'dz.background',
};

export function PhoneDesigner({ slug, session, onChange }: Props) {
  /*
   * Whether the session has a translation selected.
   *
   * Only a preset's arrangement reads this: with no translation the other
   * three panels drop into the space it would have used, so the layout does
   * not carry a gap for something that will not be drawn.
   */
  const withTranslation = session.translationId !== null;
  const t = useT();
  const ed = useEditor({ slug });
  const [selected, setSelected] = useState<Selection | null>({
    kind: 'element',
    id: 'arabic',
  });
  const [tab, setTab] = useState<Tab>('presets');
  /*
   * Which preset was last applied, for the picker's checked state only.
   *
   * Not stored in the design: once anything is dragged or recoloured the
   * design is no longer that preset, and a design.json claiming otherwise
   * would be a second source of truth about how it looks.
   */
  const [appliedPreset, setAppliedPreset] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const fontRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const imageBgRef = useRef<HTMLInputElement>(null);

  const { design } = ed;

  /*
   * The design's own faces, so the preview uses the same type playback will.
   * Shared with the player rather than reimplemented — a second loader is a
   * second chance for the two to disagree about which face is in use.
   */
  useDesignFonts(design, ed.assetUrl);

  /*
   * Selecting something on the canvas opens its controls, so a tap does not
   * silently change what the sliders in a different tab are pointed at.
   *
   * Skipped on the FIRST run. The designer mounts with the Arabic element
   * already selected, so an unguarded effect fired immediately and dragged the
   * sheet off the Presets tab it opens on — the tab was unreachable without
   * tapping it back.
   */
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (selected) setTab('style');
  }, [selected]);

  if (!design) return <div className="dz-msg">{t('dz.loading')}</div>;

  const selectedElementId = selected?.kind === 'element' ? selected.id : null;
  const el = selectedElementId ? design.elements[selectedElementId] : null;
  const shape =
    selected?.kind === 'shape'
      ? (design.shapes.find((s) => s.id === selected.id) ?? null)
      : null;

  const families = [...BUILTIN_FONTS, ...Object.keys(design.fonts)];
  /** A wallpaper rather than footage — decides whether motion is offered. */
  const stillBackground = isStillBackground(design.background.file);

  /*
   * The layer list is the stack, top of the list = front of the canvas — so it
   * runs in REVERSE of draw order, which goes back to front. Draw order would
   * put the frontmost item at the bottom, which reads backwards to anyone who
   * has used a layers panel.
   */
  const layers = [...stackingOrder(design)].reverse();

  /**
   * Write the design out as a portable `.qsd`.
   *
   * Carries the design plus every file the viewer supplied. Files still coming
   * from the APK — a bundled design's background and preview — are fetched
   * back out of the bundle so the archive is self-contained: a .qsd that
   * referred to a file only this build has is one that opens nowhere else,
   * which is the whole thing the container format exists to avoid.
   */
  async function exportQsd() {
    if (!design) return;
    setExporting(true);
    setExportError(null);
    try {
      const files: Record<string, Blob> = {
        ...ed.files,
        'design.json': new Blob([JSON.stringify(design, null, 2)], {
          type: 'application/json',
        }),
      };

      const needed = [
        design.background.file,
        ...Object.values(design.fonts).map((f) => f.file),
        ...design.shapes.map((s) => s.file),
      ];
      for (const name of needed) {
        if (!name || name in files) continue;
        const res = await fetch(ed.assetUrl(name));
        if (!res.ok) throw new Error(`${name} is missing from this design`);
        files[name] = await res.blob();
      }

      const blob = await writeQsd(files);
      /*
       * A download, not a share sheet: the WebView serves this app, and an
       * <a download> is what Android's own download manager understands. A
       * Tauri share plugin would be the nicer gesture and is not installed.
       */
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${design.name || slug}.qsd`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      // Surfaced rather than swallowed: a tap that produces no file and no
      // message is indistinguishable from a broken button.
      setExportError(e instanceof Error ? e.message : t('dz.exportFailed'));
    } finally {
      setExporting(false);
    }
  }

  /** The styling controls for an element's panel. */
  const boxFields = (style: BoxStyle, onChange: (patch: Partial<BoxStyle>) => void) => (
    <>
      <label className="dz-field">
        <span className="dz-field-head">
          {t('dz.fill')}
          <button
            className="dz-link"
            onClick={() =>
              onChange({
                gradient: style.gradient ? null : { from: style.fill, to: '#0b1533', angle: 90 },
              })
            }
          >
            {style.gradient ? t('dz.useSolid') : t('dz.useGradient')}
          </button>
        </span>
        {style.gradient ? (
          <span className="dz-row">
            <input
              type="color"
              value={style.gradient.from}
              aria-label={t('dz.gradientStart')}
              onChange={(e) =>
                onChange({ gradient: { ...style.gradient!, from: e.target.value } })
              }
            />
            <input
              type="color"
              value={style.gradient.to}
              aria-label={t('dz.gradientEnd')}
              onChange={(e) => onChange({ gradient: { ...style.gradient!, to: e.target.value } })}
            />
          </span>
        ) : (
          <input
            type="color"
            value={style.fill}
            onChange={(e) => onChange({ fill: e.target.value })}
          />
        )}
      </label>

      {style.gradient && (
        <label className="dz-field">
          {t('dz.gradientAngle', { n: Math.round(style.gradient.angle) })}
          <input
            type="range"
            min={0}
            max={360}
            value={style.gradient.angle}
            onChange={(e) =>
              onChange({ gradient: { ...style.gradient!, angle: Number(e.target.value) } })
            }
          />
        </label>
      )}

      <label className="dz-field">
        {t('dz.cornerRadius', { n: style.cornerRadius })}
        <input
          type="range"
          min={0}
          max={200}
          value={style.cornerRadius}
          onChange={(e) => onChange({ cornerRadius: Number(e.target.value) })}
        />
      </label>

      <label className="dz-field">
        {t('dz.border', { n: style.borderWidth })}
        <input
          type="range"
          min={0}
          max={40}
          value={style.borderWidth}
          onChange={(e) => onChange({ borderWidth: Number(e.target.value) })}
        />
      </label>

      {style.borderWidth > 0 && (
        <>
          <label className="dz-field">
            {t('dz.borderColour')}
            <input
              type="color"
              value={style.borderColor}
              onChange={(e) => onChange({ borderColor: e.target.value })}
            />
          </label>
          <label className="dz-check">
            <input
              type="checkbox"
              checked={style.borderDash.length > 0}
              onChange={(e) =>
                onChange({
                  // Proportional to the width, so it stays visibly dashed at
                  // any border thickness.
                  borderDash: e.target.checked
                    ? [style.borderWidth * 3, style.borderWidth * 2]
                    : [],
                })
              }
            />
            {t('dz.dashed')}
          </label>
        </>
      )}

      <label className="dz-field">
        {t('dz.boxShadow', { n: Math.round(style.shadowIntensity * 100) })}
        <input
          type="range"
          min={0}
          max={100}
          value={style.shadowIntensity * 100}
          onChange={(e) => onChange({ shadowIntensity: Number(e.target.value) / 100 })}
        />
      </label>

      {style.shadowIntensity > 0 && (
        <>
          <label className="dz-field">
            {t('dz.shadowColour')}
            <input
              type="color"
              value={style.shadowColor}
              onChange={(e) => onChange({ shadowColor: e.target.value })}
            />
          </label>
          <label className="dz-field">
            {t('dz.shadowBlur', { n: style.shadowBlur })}
            <input
              type="range"
              min={0}
              max={100}
              value={style.shadowBlur}
              onChange={(e) => onChange({ shadowBlur: Number(e.target.value) })}
            />
          </label>
          <label className="dz-field">
            {t('dz.shadowOffset', { n: style.shadowOffsetY })}
            <input
              type="range"
              min={-50}
              max={50}
              value={style.shadowOffsetY}
              onChange={(e) => onChange({ shadowOffsetY: Number(e.target.value) })}
            />
          </label>
        </>
      )}
    </>
  );

  return (
    <div className="dz">
      {/* No back button: the tab bar is how you leave, so an arrow here would
          be a second way out that goes somewhere less obvious. */}
      <header className="dz-head">
        <input
          className="dz-name"
          value={design.name}
          onChange={(e) => ed.setName(e.target.value)}
          aria-label={t('dz.name')}
        />
        <span className="dz-state">
          {exportError ?? ed.error ?? (ed.saving ? t('dz.saving') : t('dz.saved'))}
        </span>
      </header>

      <DesignEditStage
        design={design}
        withTranslation={withTranslation}
        assetUrl={ed.assetUrl}
        selected={selected}
        onChange={ed.setElement}
        onChangeShape={ed.setShape}
        onSelect={setSelected}
      />

      <nav className="dz-tabs">
        {(Object.keys(TAB_LABELS) as Tab[]).map((k) => (
          <button
            key={k}
            className={`dz-tab${tab === k ? ' dz-tab--on' : ''}`}
            onClick={() => setTab(k)}
          >
            {t(TAB_LABELS[k])}
          </button>
        ))}
      </nav>

      <div className="dz-sheet">
        {tab === 'presets' && (
          <>
            {/*
              Which design, before how it looks. The picker sits above the
              presets because choosing the wrong one and then restyling it is
              work thrown away.
            */}
            <h3>{t('dz.design')}</h3>
            <DesignPicker
              selected={session.designSlug}
              onSelect={(designSlug) => onChange({ designSlug })}
            />

            <h3>{t('dz.preset')}</h3>
            <p className="dz-hint">
              {t('dz.presetHint')}
            </p>
            <div className="dz-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={`dz-preset${appliedPreset === p.id ? ' dz-preset--on' : ''}`}
                  onClick={() => {
                    ed.replace((d) => (d ? applyPreset(d, p) : d));
                    setAppliedPreset(p.id);
                  }}
                >
                  {/*
                    The swatch shows the preset's own two colours as the
                    gradient it would draw, with its real border and radius —
                    so the tile is a miniature of the panel rather than a
                    generic chip.
                  */}
                  <span
                    className="dz-preset-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${p.swatch[0]}, ${p.swatch[1]})`,
                      borderColor: p.panel.borderColor,
                      borderWidth: Math.min(p.panel.borderWidth, 3) || 1,
                      borderRadius: Math.min(p.panel.cornerRadius, 14),
                    }}
                  >
                    <span style={{ color: p.text.label }}>Aa</span>
                  </span>
                  <span className="dz-preset-name">{p.name}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === 'layers' && (
          <>
            {layers.map((entry, i) => {
              const isShape = entry.kind === 'shape';
              /*
               * `ELEMENT_LABELS` is the design MODEL's vocabulary, shared with
               * the renderer, which has no interface language. It is mapped
               * onto a translated key here rather than translated in place.
               */
              const label = isShape
                ? entry.id
                : t(`el.${entry.id}` as TKey);
              const visible = isShape
                ? (design.shapes.find((s) => s.id === entry.id)?.visible ?? false)
                : design.elements[entry.id as ElementId].visible;

              return (
                <div
                  key={`${entry.kind}:${entry.id}`}
                  className={`dz-layer${
                    selected?.kind === entry.kind && selected.id === entry.id
                      ? ' dz-layer--on'
                      : ''
                  }`}
                  onClick={() =>
                    setSelected(
                      isShape
                        ? { kind: 'shape', id: entry.id }
                        : { kind: 'element', id: entry.id as ElementId }
                    )
                  }
                >
                  <span className="dz-layer-name">{label}</span>

                  {/*
                    Up moves toward the FRONT of the canvas, which is toward the
                    top of this list — so it steps forward in draw order (+1),
                    and the buttons disable at the ends of the list rather than
                    at the ends of the draw order.
                  */}
                  <button
                    className="dz-link"
                    disabled={i === 0}
                    aria-label={t('dz.forward')}
                    onClick={(e) => {
                      e.stopPropagation();
                      ed.restack(entry, 1);
                    }}
                  >
                    ▲
                  </button>
                  <button
                    className="dz-link"
                    disabled={i === layers.length - 1}
                    aria-label={t('dz.backward')}
                    onClick={(e) => {
                      e.stopPropagation();
                      ed.restack(entry, -1);
                    }}
                  >
                    ▼
                  </button>
                  <input
                    type="checkbox"
                    checked={visible}
                    aria-label={t('dz.visible', { name: label })}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      isShape
                        ? ed.patchShape(entry.id, { visible: e.target.checked })
                        : ed.patchElement(entry.id as ElementId, { visible: e.target.checked })
                    }
                  />
                </div>
              );
            })}

            <div className="dz-row">
              <button className="dz-btn" onClick={() => imageRef.current?.click()}>
                {t('dz.addImage')}
              </button>
            </div>
          </>
        )}

        {tab === 'style' && !el && !shape && (
          <p className="dz-hint">{t('dz.tapToStyle')}</p>
        )}

        {tab === 'style' && el && selectedElementId && (
          <>
            <h3>{t(`el.${selectedElementId}` as TKey)}</h3>

            {/* Geometry as numbers too: typing 960 to centre something is a
                reasonable thing to want, and easier than dragging to it. */}
            <div className="dz-grid">
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <label key={k}>
                  {k.toUpperCase()}
                  <input
                    type="number"
                    value={Math.round(el[k])}
                    onChange={(e) =>
                      ed.patchElement(selectedElementId, { [k]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
            </div>

            {/*
              The Quranic body text is fixed to UthmanicHafs — the verses are
              fetched as `text_qpc_hafs`, which only that face draws correctly.
              Stated rather than hidden: an absent Font control reads as a
              missing feature, while saying so reads as deliberate.
            */}
            {selectedElementId === 'arabic' ? (
              <div className="dz-field">
                {t('dz.font')}
                <span className="dz-fixed">{el.fontFamily}</span>
                <small className="dz-hint">
                  {t('dz.fontFixed')}
                </small>
              </div>
            ) : (
              <label className="dz-field">
                {t('dz.font')}
                <select
                  value={el.fontFamily}
                  onChange={(e) =>
                    ed.patchElement(selectedElementId, { fontFamily: e.target.value })
                  }
                >
                  {families.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="dz-field">
              {t('dz.size', { n: el.fontSize })}
              <input
                type="range"
                min={8}
                max={200}
                value={el.fontSize}
                onChange={(e) =>
                  ed.patchElement(selectedElementId, { fontSize: Number(e.target.value) })
                }
              />
            </label>

            <label className="dz-field">
              {t('dz.colour')}
              <input
                type="color"
                value={el.color}
                onChange={(e) => ed.patchElement(selectedElementId, { color: e.target.value })}
              />
            </label>

            <label className="dz-field">
              {t('dz.align')}
              <select
                value={el.align}
                onChange={(e) =>
                  ed.patchElement(selectedElementId, {
                    align: e.target.value as 'start' | 'center' | 'end',
                  })
                }
              >
                <option value="start">{t('dz.alignStart')}</option>
                <option value="center">{t('dz.alignCenter')}</option>
                <option value="end">{t('dz.alignEnd')}</option>
              </select>
            </label>

            {selectedElementId === 'arabic' && (
              <>
                <label className="dz-field">
                  {t('dz.highlight')}
                  <input
                    type="color"
                    value={el.highlightColor}
                    onChange={(e) =>
                      ed.patchElement(selectedElementId, { highlightColor: e.target.value })
                    }
                  />
                </label>
                <label className="dz-field">
                  {t('dz.glow', { n: Math.round(el.highlightIntensity * 100) })}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={el.highlightIntensity * 100}
                    onChange={(e) =>
                      ed.patchElement(selectedElementId, {
                        highlightIntensity: Number(e.target.value) / 100,
                      })
                    }
                  />
                </label>
              </>
            )}

            <label className="dz-field">
              {t('dz.textShadow', { n: Math.round(el.shadowIntensity * 100) })}
              <input
                type="range"
                min={0}
                max={100}
                value={el.shadowIntensity * 100}
                onChange={(e) =>
                  ed.patchElement(selectedElementId, {
                    shadowIntensity: Number(e.target.value) / 100,
                  })
                }
              />
            </label>

            {/*
              The panel: the same box vocabulary the shapes get, so an element
              can be bare text, a tinted plate or a bordered card without
              placing a box behind it.
            */}
            <label className="dz-field">
              {t('dz.panel', { n: Math.round(el.panel.opacity * 100) })}
              <input
                type="range"
                min={0}
                max={100}
                value={el.panel.opacity * 100}
                onChange={(e) =>
                  ed.patchElement(selectedElementId, {
                    panel: { ...el.panel, opacity: Number(e.target.value) / 100 },
                  })
                }
              />
            </label>

            {/* The rest is meaningless on a panel nobody can see. */}
            {el.panel.opacity > 0 &&
              boxFields(el.panel, (patch) =>
                ed.patchElement(selectedElementId, { panel: { ...el.panel, ...patch } })
              )}

            {/*
              Stated rather than offered as a toggle: these two never wrap, so
              a checkbox here would be one that does nothing. A wrapped name
              reflows the layout mid-recitation as the name changes length.
            */}
            {(selectedElementId === 'surah' || selectedElementId === 'reciter') && (
              <p className="dz-hint">{t('dz.noWrapAlways')}</p>
            )}
          </>
        )}

        {tab === 'style' && shape && (
          <>
            <h3>{shape.id}</h3>

            <div className="dz-grid">
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <label key={k}>
                  {k.toUpperCase()}
                  <input
                    type="number"
                    value={Math.round(shape[k])}
                    onChange={(e) => ed.patchShape(shape.id, { [k]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>

            <label className="dz-field">
              {t('dz.opacity', { n: Math.round(shape.opacity * 100) })}
              <input
                type="range"
                min={0}
                max={100}
                value={shape.opacity * 100}
                onChange={(e) =>
                  ed.patchShape(shape.id, { opacity: Number(e.target.value) / 100 })
                }
              />
            </label>

            <label className="dz-field">
              {t('dz.rotation', { n: Math.round(shape.rotation) })}
              <input
                type="range"
                min={-180}
                max={180}
                value={shape.rotation}
                onChange={(e) => ed.patchShape(shape.id, { rotation: Number(e.target.value) })}
              />
            </label>

            <div className="dz-row">
              {/*
                Dragging a corner resizes freely, so this puts an image back on
                its own proportions — the most likely thing to want undone.
              */}
              <button
                className="dz-btn"
                onClick={() => {
                  const img = new Image();
                  img.onload = () => {
                    if (!img.naturalWidth || !img.naturalHeight) return;
                    ed.patchShape(shape.id, {
                      h: Math.round((shape.w * img.naturalHeight) / img.naturalWidth),
                    });
                  };
                  img.src = ed.assetUrl(shape.file);
                }}
              >
                {t('dz.fixAspect')}
              </button>
              <button
                className="dz-btn"
                onClick={() => {
                  setSelected(null);
                  ed.removeAsset('shape', shape.id);
                }}
              >
                {t('dz.remove')}
              </button>
            </div>
          </>
        )}

        {tab === 'background' && (
          <>
            <label className="dz-field">
              {t('dz.dim', { n: Math.round(design.background.dim * 100) })}
              <input
                type="range"
                min={0}
                max={100}
                value={design.background.dim * 100}
                onChange={(e) => ed.setDim(Number(e.target.value) / 100)}
              />
            </label>

            <div className="dz-row">
              <button className="dz-btn" onClick={() => videoRef.current?.click()}>
                {stillBackground ? t('dz.useVideo') : design.background.file ? t('dz.replaceVideo') : t('dz.video')}
              </button>
              <button className="dz-btn" onClick={() => imageBgRef.current?.click()}>
                {stillBackground ? t('dz.replaceWallpaper') : t('dz.wallpaper')}
              </button>
              {design.background.file && (
                <button className="dz-btn" onClick={() => ed.removeAsset('background')}>
                  Remove
                </button>
              )}
            </div>

            {/*
              Motion belongs to a still only. A video already moves, and a
              drift laid over footage fights it — so rather than offer a
              control that would look broken, it is simply not shown.
            */}
            {stillBackground && (
              <>
                <h3>{t('dz.motion')}</h3>
                <div className="dz-motions">
                  {BACKGROUND_MOTIONS.map((m) => (
                    <button
                      key={m}
                      className={`dz-motion${
                        design.background.motion === m ? ' dz-motion--on' : ''
                      }`}
                      onClick={() => ed.setMotion(m)}
                    >
                      {/* Named for what they LOOK like rather than the technique — the
                          person choosing is judging an effect, not configuring one. */}
                      {t(`motion.${m}` as TKey)}
                    </button>
                  ))}
                </div>

                {design.background.motion !== 'none' && (
                  <label className="dz-field">
                    {t('dz.strength', { n: Math.round(design.background.motionStrength * 100) })}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={design.background.motionStrength * 100}
                      onChange={(e) =>
                        ed.setMotionStrength(Number(e.target.value) / 100)
                      }
                    />
                  </label>
                )}

                <p className="dz-hint">
                  {t('dz.motionHint')}
                </p>
              </>
            )}

            <p className="dz-hint">
              {t('dz.fileHint')}
            </p>

            <h3>{t('dz.fonts')}</h3>
            <ul className="dz-fonts">
              {BUILTIN_FONTS.map((f) => (
                <li key={f}>
                  <span style={{ fontFamily: `"${f}", serif` }}>{f}</span>
                  <em>{t('dz.builtIn')}</em>
                </li>
              ))}
              {Object.keys(design.fonts).map((f) => (
                <li key={f}>
                  <span style={{ fontFamily: `"${f}", serif` }}>{f}</span>
                  <button className="dz-link" onClick={() => ed.removeAsset('font', f)}>
                    {t('dz.removeLower')}
                  </button>
                </li>
              ))}
            </ul>
            <div className="dz-row">
              <button className="dz-btn" onClick={() => fontRef.current?.click()}>
                {t('dz.addFont')}
              </button>
            </div>

            <h3>{t('dz.thisDesign')}</h3>
            <div className="dz-row">
              <button className="dz-btn" disabled={exporting} onClick={() => void exportQsd()}>
                {exporting ? t('dz.exporting') : t('dz.export')}
              </button>
              <button
                className="dz-btn"
                onClick={() => {
                  setSelected(null);
                  void ed.revert();
                }}
              >
                {t('dz.revert')}
              </button>
            </div>
            <p className="dz-hint">
              {t('dz.revertHint')}
            </p>
          </>
        )}
      </div>

      <input
        ref={imageBgRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void ed.addAsset('background', f);
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void ed.addAsset('background', f);
        }}
      />
      <input
        ref={fontRef}
        type="file"
        accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void ed.addAsset('font', f);
        }}
      />
      <input
        ref={imageRef}
        type="file"
        accept=".png,.svg,image/png,image/svg+xml"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void ed.addAsset('shape', f);
        }}
      />
    </div>
  );
}
