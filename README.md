# Aether Opaline

One install for the HaCasa Glass look: the transparent theme with its rotating gradient background, plus the
patched HaCasa dashboard card and its helper scripts.

## What it installs
- **Theme** `HaCasa Glass` (copied to `/config/themes`) and the animated gradient / frosted sidebar and menus.
- **Dashboard scripts**, registered as Lovelace resources: the patched `hacasa-nova` card, auto-room, energy charts
  (`hcn-energy-chart`), guest-mode modal and TV navigation.

## Requirements
- `frontend: themes: !include_dir_merge_named themes` in `configuration.yaml` (usual themes setup).
- Dashboards in storage mode (the default).
- Install from HACS/Marketplace: **card-mod** and **Statistics Graph Chart Card** (the energy charts embed it).
- Do not also install the original HaCasa card: its file has the same name and this one is the patched copy.

## Install (HACS / Marketplace)
1. Add this repository as a custom repository, category **Integration**, and download it. Restart Home Assistant.
2. Settings → Devices & services → Add integration → **Aether Opaline**.
3. Create a dashboard (Settings → Dashboards → Add, e.g. url `hacasa-nova`), open it, ⋮ → Edit → Raw configuration editor:
   ```yaml
   views:
     - title: HaCasa
       path: home
       type: panel
       cards:
         - type: custom:hacasa-nova-card
   ```
4. Profile → Theme → **HaCasa Glass**.

If a resource with the same file name is already registered (for example an earlier `/local/...` install),
the integration leaves it alone, so existing setups keep working unchanged.

Not included: your own room layout and entity-specific bits (these are per home).
HaCasa Nova itself is by damianeickhoff (https://github.com/damianeickhoff/HaCasa); this repo ships a locally patched copy.
