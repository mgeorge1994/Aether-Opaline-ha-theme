# Aether Opaline HA theme

Transparent "glass" theme for Home Assistant (dark only): frosted sidebar, toolbars, cards, dialogs and menus
over a moving gradient background. Built to match the HaCasa dashboard card.

## Install
1. Copy `themes/hacasa_glass.yaml` to `/config/themes/` (needs `frontend: themes: !include_dir_merge_named themes`).
2. Copy `www/hacasa-bg-early.js` to `/config/www/` and add it in `configuration.yaml`:
   ```yaml
   frontend:
     extra_module_url:
       - /local/hacasa-bg-early.js
   ```
3. Restart, then pick **HaCasa Glass** in your profile. Tweaks to the theme only need `frontend.reload_themes`.

The `hacasa-glass: "1"` marker in the theme turns the gradient layer and extra frosting on; other themes turn both off.
