import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  manifest: {
    name: 'YouSurf',
    description: "A chill 3D rhythm runner that builds its road from the song you're playing on YouTube Music.",
    permissions: ['storage'],
    // Content scripts in the page's own world need it.
    minimum_chrome_version: '111',
    action: { default_title: 'YouSurf (Alt+Shift+G)' },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+G' },
        description: 'Open or close YouSurf',
      },
    },
  },
});
