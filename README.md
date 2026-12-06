# Ember

A lightweight Minecraft PvP and quality-of-life client (a Fabric mod) with its own Windows launcher.

| Part | Folder | What it is |
| --- | --- | --- |
| Ember Client | [`client/`](client) | Fabric mod for Minecraft 26.2 |
| Ember Launcher | [`launcher/`](launcher) | Electron app that installs Java, Minecraft, Fabric and Ember, then starts the game |

## Ember Client

- **HUD you can drag around:** FPS, CPS, coordinates, direction, ping, speed, clock, RAM, biome, server, keystrokes, potion effects and armor
- **Zoom:** hold **C**, scroll to change the zoom level
- **Fullbright:** **G**
- **Ember menu:** **Right Shift**. Turn modules on and off, pick an accent color, scale the HUD, and open the layout editor (grid, snap guides, right-click to hide an element)

### Build

Needs JDK 25.

```powershell
cd client
.\gradlew.bat build
```

The jar lands in `client/build/libs/`. To use it without the launcher, install it with Fabric Loader 0.20.1 and Fabric API `0.161.0+26.2`.

## Ember Launcher

- **Two ways to play Java Edition** (both need a copy of the game you own):
  - **Official launcher (default):** Play adds an "Ember Client" profile to Mojang's Minecraft Launcher and opens it. You sign in there as usual, so Ember needs no Azure app. The profile uses `%APPDATA%\.ember\instance` as its game folder, so your normal `.minecraft` mods stay untouched. Close the official launcher before pressing Play, because it overwrites its profile list when it closes.
  - **Microsoft sign-in (optional):** play straight from Ember. This needs an approved Azure app ID (see below). Ownership is checked at sign-in and again before every launch.
- **Profiles (like CurseForge instances):** create profiles with any Minecraft Java release from 1.8 on, with Fabric or Quilt (1.14+), Forge (1.13.2+), NeoForge (1.20.2+) or no mod loader. Forge and NeoForge are set up by running their own official installer, like other launchers do. Each profile has its own mods, worlds and settings folder. The built-in **Ember Client** profile (26.2 + Fabric) is the only one with Ember's HUD, zoom and fullbright, because the Ember mod is made for that version. Versions older than 1.8, and Forge for 1.12.2 and older, aren't supported.
- **Other Minecraft games:** Ember finds Minecraft games installed from the Microsoft Store or Xbox app (Bedrock Edition, Dungeons, Legends, Education Edition, Preview) and shows a button to start each one. They start as they are: Ember's features are Java-only.
- **Mods:** browse Modrinth for mods, resource packs and shaders, read a project's full description, and install it in one click. Required dependencies come along automatically. Installed items can be turned off or removed.
- **Servers:** save servers and see players online, ping and icon. With Microsoft sign-in, Join connects directly. In official-launcher mode, Join opens the official launcher and your saved servers appear in the in-game **Multiplayer** list.
- **Gallery** of your screenshots, play-time stats on Home
- **Themes:** Fire (dark), Ice (light) and Kawaii, with animated mascots and sounds
- **Settings:** memory, resolution, fullscreen, Java arguments, live game console (also for games started through the official launcher, read from the profile's log file, with filter, copy and save), quick links to the game, mods and screenshots folders
- **Auto-update:** the installed launcher downloads new versions from this repository's releases in the background and installs them when you restart it. The portable exe can't replace itself, so it only tells you when a new version is out.
- Only one launcher window runs at a time, and it remembers its size and position.

Everything is installed into `%APPDATA%\.ember`. Files that already exist in `%APPDATA%\.minecraft` are reused when their checksum matches.

### Microsoft sign-in setup (optional)

You only need this to play without the official launcher. Minecraft's API only accepts sign-ins from Azure apps that Mojang has approved:

1. Create an app registration in the [Azure portal](https://portal.azure.com/) (personal Microsoft accounts, public client / device code flow enabled).
2. Ask Mojang for API access at [aka.ms/mce-reviewappid](https://aka.ms/mce-reviewappid).
3. Paste the app's client ID into **Settings → Microsoft sign-in**.

### Run from source

Needs Node.js 22 or newer.

```powershell
cd launcher
npm install
npm start
```

`launcher/mods/` holds the Ember jar the launcher installs. Copy a fresh client build there after changing the client.

### Checks

```powershell
npm run verify
```

This runs a syntax check, the TypeScript type check (`tsc` over the JavaScript, no build step) and the unit tests in `launcher/test/`.

### Build the Windows exe

```powershell
npm run dist
```

This runs `verify` first, then writes an installer (`Ember-Launcher-Setup-<version>.exe`) and a portable exe to `launcher/dist/`. The exes are not code-signed yet, so Windows SmartScreen warns on first start (**More info → Run anyway**). See [SECURITY.md](SECURITY.md#code-signing) for how to sign them.

### Network note

If your antivirus re-signs HTTPS traffic, builds need the Windows certificate store:

```powershell
$env:JAVA_TOOL_OPTIONS='-Djavax.net.ssl.trustStoreType=Windows-ROOT'   # Gradle
$env:NODE_OPTIONS='--use-system-ca'                                     # npm install
```

The launcher itself uses Electron's network stack, which already trusts the Windows store.

## Security

How the launcher protects your account and your PC, and how to report a problem: [SECURITY.md](SECURITY.md).

## Legal

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.

Ember is a free, non-commercial fan project. Minecraft is a trademark of Mojang AB. Ember follows the [Minecraft EULA](https://www.minecraft.net/eula) and [Usage Guidelines](https://www.minecraft.net/usage-guidelines):

- **No game files are shipped.** Minecraft, its libraries and assets, and the Java runtime are downloaded from Mojang's own servers.
- **You need your own copy** of the game. Ember signs in through Microsoft or Mojang's official launcher, and has no offline or cracked mode.
- **Other Minecraft games** (Bedrock, Dungeons and so on) are only started through Windows. Ember doesn't touch their files or copy protection.
- **No official Minecraft logos or branding** are used.

## License

The repository is [MIT](LICENSE) licensed. The client mod in `client/` is [CC0](client/LICENSE).
