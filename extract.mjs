// Reads presets.ts through the real module, so the site cannot drift from it.
import { PRESETS } from './src/design/presets.ts';
const out = PRESETS.map(p => ({
  id: p.id, name: p.name,
  text: p.text,
  panel: {
    fill: p.panel.fill,
    gradient: p.panel.gradient ?? null,
    borderColor: p.panel.borderColor,
    borderWidth: p.panel.borderWidth,
    cornerRadius: p.panel.cornerRadius,
    opacity: p.panel.opacity,
    borderStyle: p.panel.borderStyle ?? null,
    shadow: p.panel.shadow ?? null,
  },
}));
console.log(JSON.stringify(out));
