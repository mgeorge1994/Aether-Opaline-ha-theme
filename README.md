# Aether Opaline

A transparent, frosted-glass theme for Home Assistant with a rotating gradient background, plus a full dashboard
(rooms, climate, energy and gas charts) and its helper scripts, in a single install.

## What it installs
- **Theme** `Aether Opaline` (copied to `/config/themes`) and the animated gradient / frosted sidebar and menus.
- **Dashboard scripts**, registered as Lovelace resources: the `aether-opaline` card, auto-room, energy charts
  (`hcn-energy-chart`), guest-mode modal and TV navigation.

The extra cards and modals in `www/` are not installed by the integration: copy the ones you want to `/config/www` and add
them as resources (`/local/<file>`). They contain the entity ids of the author's home, so adapt them first.

## Requirements
- `frontend: themes: !include_dir_merge_named themes` in `configuration.yaml` (usual themes setup).
- Dashboards in storage mode (the default).
- Install from HACS/Marketplace: **card-mod** and **Statistics Graph Chart Card** (the energy charts embed it; it is
  not bundled, see the disclaimer).

## Install (HACS / Marketplace)
1. Add this repository as a custom repository, category **Integration**, and download it. Restart Home Assistant.
2. Settings → Devices & services → Add integration → **Aether Opaline**.
3. Create a dashboard (Settings → Dashboards → Add, url `aether-opaline`), open it, ⋮ → Edit → Raw configuration editor:
   ```yaml
   views:
     - title: Aether Opaline
       path: home
       type: panel
       cards:
         - type: custom:aether-opaline-card
   ```
4. Profile → Theme → **Aether Opaline**.

If a resource with the same file name is already registered (for example an earlier `/local/...` install),
the integration leaves it alone, so existing setups keep working unchanged.

Not included: your own room layout and entity-specific bits (these are per home).

## Disclaimer
Aether Opaline is an independent project. Its theme look and dashboard card are **based on the HaCasa theme /
HaCasa Nova by Damian Eickhoff** (https://github.com/damianeickhoff/HaCasa, MIT License). It has been renamed, changed
and is maintained separately; it does not receive updates from HaCasa and is not affiliated with or endorsed by its author.

The energy and gas charts are built on the **Statistics Graph Chart Card** by cataseven
(https://github.com/cataseven/Statistics-Graph-Chart-Card). That card is a separate project with its own license; it is
not included here and must be installed from HACS.

Licenses and copyright notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
