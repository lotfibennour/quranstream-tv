import { useEffect, useState } from 'react';
import { Play } from './Play';
import { Setup } from './Setup';
import { PhoneHome } from './PhoneHome';
import { isPhone } from './isPhone';
import { useLandscape } from './useLandscape';
import { useSession } from './session';
import { moveFocus, type Dir } from './spatial';
import './tv.css';

/**
 * Two screens, one state. No router: there is nowhere else to go, and a URL on
 * a TV is not something anyone types or shares.
 *
 * On a phone or tablet the setup screen is `PhoneHome`, which carries its own
 * Recitation and Design tabs. The designer is reachable only there — a TV has
 * no pointer to drag an element with, and the D-pad moves focus between
 * controls rather than a box across a canvas.
 *
 * Arrow keys move focus on the setup screen only — on the play screen they
 * seek, which `Play` handles itself.
 *
 * The setup screen has two layouts, chosen once at startup: the TV's three
 * columns driven by a D-pad, or the phone's single scrolling column driven by
 * touch. One APK carries both. The play screen is shared — it is a design
 * scaled to fit whatever panel it is on, which is already resolution-agnostic.
 */

/** Fixed for the life of the process: a phone does not become a TV. */
const PHONE = isPhone();

const DIRS: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export default function App() {
  const { session, change } = useSession();
  const [playing, setPlaying] = useState(false);

  /*
   * Landscape while playing, on a phone only.
   *
   * Called unconditionally and gated by its argument, so the hook runs in the
   * same order on every render — the play screen returns early below.
   */
  useLandscape(PHONE && playing);

  useEffect(() => {
    // Not on a phone: there is no D-pad to serve, and preventDefault on the
    // arrow keys would break the soft keyboard's own cursor movement.
    if (playing || PHONE) return;

    const onKey = (e: KeyboardEvent) => {
      const dir = DIRS[e.key];
      if (dir) {
        // Prevented unconditionally: the browser's own scrolling would fight
        // the scrollIntoView that follows focus.
        e.preventDefault();
        moveFocus(dir);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing]);

  if (playing)
    return (
      <Play
        session={session}
        onExit={() => setPlaying(false)}
        /*
         * 1 through 114, then back to 1 — the same reciter throughout, so a TV
         * left on recites the whole Quran and starts over rather than stopping
         * on an-Nas. Chapter numbers are contiguous, so this is arithmetic
         * rather than a lookup into the catalog.
         */
        onAdvance={() => change({ chapterId: (session.chapterId % 114) + 1 })}
      />
    );

  if (PHONE)
    return <PhoneHome session={session} onChange={change} onStart={() => setPlaying(true)} />;

  return <Setup session={session} onChange={change} onStart={() => setPlaying(true)} />;
}
