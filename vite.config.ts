import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * QuranStream, Android TV build.
 *
 * Separate from the root app on purpose: that one is a control panel driving a
 * display through a Node server, and none of the server half can exist on
 * Android. This build is the two screens a viewer needs, reading a snapshot
 * bundled into the APK.
 *
 * `base: './'` is what makes that work — every asset is fetched relative to the
 * page, so the app does not care what scheme or origin Android serves it from.
 */
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
