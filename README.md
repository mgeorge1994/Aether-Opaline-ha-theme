# Aether Opaline HA theme

Transparent "glass" theme for Home Assistant (dark only): frosted sidebar, toolbars, cards, dialogs and menus
over a slowly rotating gradient background. Built to match the HaCasa dashboard card.

## Install (HACS / Marketplace)
1. Add this repository as a custom repository, category **Integration**, and download it.
2. Restart Home Assistant, then **Settings → Devices & services → Add integration → Aether Opaline**.
3. Profile → Theme → **HaCasa Glass**.

The integration copies the theme into `/config/themes` and loads the gradient script for you.
Your `configuration.yaml` needs `frontend: themes: !include_dir_merge_named themes` (the usual themes setup).

## Manual install
Copy `custom_components/aether_opaline/themes/hacasa_glass.yaml` to `/config/themes/` and
`custom_components/aether_opaline/www/hacasa-bg-early.js` to `/config/www/`, then add
`/local/hacasa-bg-early.js` under `frontend: extra_module_url:`.

The `hacasa-glass: "1"` marker in the theme turns the gradient and extra frosting on; other themes turn both off.
