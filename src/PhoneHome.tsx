import { useState } from 'react';
import { PhoneSetup } from './PhoneSetup';
import { PhoneDesigner } from './PhoneDesigner';
import type { Session } from './session';
import { useT, type TKey } from './i18n';

/**
 * The phone and tablet shell: two tabs over one bottom bar.
 *
 * Recitation and Design were a screen and a sub-screen reached by a button,
 * with a back arrow to return. That reads as a detour — you left setup to go
 * somewhere else — when in truth they are two halves of the same preparation:
 * what to recite, and how it should look. A tab bar says that, and it is what
 * an Android app of this shape is expected to have.
 *
 * BOTH PANES STAY MOUNTED. Switching tabs must not restart what is behind
 * them: the designer holds an unsaved edit and its own scroll position, and
 * the setup screen holds a scroll position 114 surahs long. Unmounting either
 * would throw that away every time you looked at the other one. The inactive
 * pane is hidden rather than removed, which also means the designer's canvas
 * does not re-measure and re-zoom on every switch.
 */

interface Props {
  session: Session;
  onChange: (patch: Partial<Session>) => void;
  onStart: () => void;
}

type Tab = 'recitation' | 'design';

/*
 * Text labels under the glyphs: this app has two tabs, and an icon alone asks
 * the viewer to guess which is which for no space saved.
 */
const TABS: { id: Tab; label: TKey; icon: string }[] = [
  { id: 'recitation', label: 'tab.recitation', icon: '▶' },
  { id: 'design', label: 'tab.design', icon: '✎' },
];

export function PhoneHome({ session, onChange, onStart }: Props) {
  const [tab, setTab] = useState<Tab>('recitation');
  const t = useT();

  return (
    <div className="ph-home">
      {/*
        Both panes rendered, one hidden. See the note above on why neither is
        unmounted. `hidden` rather than `display: none` in a style, so the
        inactive pane is also out of the accessibility tree and out of tab
        order rather than merely invisible.
      */}
      <div className="ph-pane" hidden={tab !== 'recitation'}>
        <PhoneSetup session={session} onChange={onChange} onStart={onStart} />
      </div>

      <div className="ph-pane" hidden={tab !== 'design'}>
        <PhoneDesigner
          slug={session.designSlug}
          session={session}
          onChange={onChange}
        />
      </div>

      <nav className="ph-tabbar">
        {TABS.map((tabDef) => (
          <button
            key={tabDef.id}
            className={`ph-tabbtn${tab === tabDef.id ? ' ph-tabbtn--on' : ''}`}
            aria-current={tab === tabDef.id ? 'page' : undefined}
            onClick={() => setTab(tabDef.id)}
          >
            <span className="ph-tabicon" aria-hidden="true">
              {tabDef.icon}
            </span>
            {t(tabDef.label)}
          </button>
        ))}
      </nav>
    </div>
  );
}
