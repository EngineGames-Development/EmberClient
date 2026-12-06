# Security

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report them privately through GitHub instead:
[Report a vulnerability](https://github.com/EngineGames-Development/EmberClient/security/advisories/new).

Include what's affected (launcher or client, version), how to reproduce it, and what an attacker could do with it. We aim to reply within 7 days. Fixes go into the next release, and reporters are credited unless they ask not to be.

## Supported versions

Only the latest launcher release gets security fixes. Older exes don't update themselves, so download the newest one from the [releases page](https://github.com/EngineGames-Development/EmberClient/releases).

## How the launcher protects you

### Your Microsoft account

- **Sign-in happens on Microsoft's own website** through the official device-code flow, opened in your normal browser. The launcher never sees your password and doesn't embed a login page.
- **Tokens are encrypted on disk** with Windows' data protection (Electron `safeStorage` / DPAPI). Only your Windows user account can read them. Older plaintext files are converted automatically.
- **Tokens never reach the launcher's UI.** The window only receives your name, UUID and skin.
- **The console hides your access token and Xbox ID.** Minecraft itself needs the token on its command line, so other programs running as your Windows user can still see it while the game runs. That's how every Minecraft launcher works.
- **Removing an account** deletes its tokens from your PC. To revoke the launcher's access completely, also remove it at [account.live.com/consent/Manage](https://account.live.com/consent/Manage).

### Play modes

- **Official launcher:** Ember never sees your account or tokens; Mojang's launcher handles sign-in and ownership. Ember only edits `launcher_profiles.json` to add or update its own "Ember Client" profile, keeps every other profile, and saves a copy as `launcher_profiles.json.ember-backup` first. It also adds your saved servers to the instance's `servers.dat` (the in-game server list), keeping servers already there and leaving a damaged file untouched. It refuses to touch a damaged file, and asks you to close the official launcher first.
- **Full play from Ember** always needs a verified Microsoft account that owns the game. There are no offline accounts.

### Updates

- The installed launcher checks this repository's GitHub releases for updates over HTTPS (`electron-updater`).
- Each download is checked against the SHA-512 hash in the release's `latest.yml` before it's installed.
- Older versions and pre-releases are never installed.
- Updates are installed when the launcher restarts, never while Minecraft is running.

### Profiles and other games

- **Forge and NeoForge** are set up with their official installer, the same way other launchers do it:
  - The installer is downloaded over HTTPS from the loader's own Maven (`maven.minecraftforge.net`, `maven.neoforged.net`).
  - It only runs if its SHA-1 matches the Maven checksum.
  - It runs with Mojang's Java runtime, which means it runs code from the Forge or NeoForge project on your PC.
- **Log4Shell protection for old versions:** Minecraft 1.7 to 1.18 always gets Mojang's patched log4j configuration, and lookups are switched off for every version.
- **Native libraries** of versions older than 1.19 are unpacked by Ember's own zip reader. Every path is checked, so a damaged or hostile jar can't write outside the natives folder.

- Profiles only accept a Minecraft release from Mojang's version list and the loaders Fabric, Quilt, Forge, NeoForge or none, and each one is stored in its own folder under `%APPDATA%\.ember\instances`. Profile files with unknown loaders, odd IDs or paths are ignored.
- Only the built-in profile gets the Ember mod.
- Other Minecraft games are found through Windows' Start-menu list and started by Windows itself. The launcher only starts IDs that are on that list right now.

### Downloads

- **HTTPS only.** Plain HTTP requests are refused.
- **Every file is verified.** Minecraft, its libraries, assets and the Java runtime are checked against the SHA-1 checksums in Mojang's manifests. Fabric libraries are checked against Maven's `.sha1` files, and Modrinth files against Modrinth's checksums. Files are written to a temporary name and only moved into place once the checksum and size match.
- **Mods only come from Modrinth's CDN** (`cdn.modrinth.com`).
- **No file is written outside `%APPDATA%\.ember`.** File names and paths from remote manifests and the UI are checked, so a hostile server response can't place files elsewhere (path traversal / "Zip Slip").

### The launcher app

- **Electron is locked down:**
  - The window runs with `sandbox`, `contextIsolation` and `nodeIntegration: false`, behind a strict Content Security Policy.
  - It can't open new windows, navigate away, or use any browser permissions.
  - There is no app menu, and DevTools are disabled in release builds.
- **The main process only trusts its own page.** Every request from the window is checked: the sender must be the launcher's page, and every argument is validated.
- **Java arguments are restricted** to tuning flags (`-XX:…`, `-D…=…`). Options that load code or run commands (`-javaagent`, `-agentpath`, `-XX:OnError`, …) are refused.
- **The game is started without a shell.** Arguments are passed as a list, so nothing in them can be interpreted as a command.
- **Mod descriptions from Modrinth** are cleaned with DOMPurify and shown in a sandboxed frame that cannot run scripts. Images load over HTTPS from the hosts the mod author linked, without a referrer. A clicked link never opens inside Ember: it opens in your normal browser, and only `http`/`https` links are allowed.
- **The release exe is hardened with Electron fuses:**
  - It can't be run as plain Node.js.
  - It ignores `NODE_OPTIONS` and `--inspect`.
  - It only loads its own `app.asar`, and checks that archive's integrity.
  - It exits if started with remote-debugging switches.

## Known limitations

- **The exe is not code-signed yet.** Windows SmartScreen shows a warning, and Windows can't confirm that the file came from us. Only download the launcher from this repository's releases page.
- **Updates aren't signature-checked yet.** Until the exe is code-signed, auto-update relies on HTTPS from GitHub and the SHA-512 in the release's `latest.yml`. Someone who takes over the GitHub account or repository could publish a malicious update.
- **Malware running as your Windows user** can still read your tokens or game files. No launcher can prevent that.

## Code signing

These are the steps to remove the SmartScreen warning, for maintainers.

1. Get a code-signing certificate. The cheapest option is [Azure Trusted Signing](https://learn.microsoft.com/azure/trusted-signing/); an OV or EV certificate from a certificate authority also works.
2. Add the signing settings to `build.win` in `launcher/package.json`. For Azure Trusted Signing:

   ```json
   "azureSignOptions": {
     "endpoint": "https://<region>.codesigning.azure.net",
     "codeSigningAccountName": "<account>",
     "certificateProfileName": "<profile>"
   }
   ```

   Keep credentials out of the repository. Azure signing reads them from the `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET` environment variables.
3. Build with `npm run dist`, then check each exe with `signtool verify /pa /v <file>.exe`.
4. Publish the SHA-256 of each exe in the release notes (`Get-FileHash <file>.exe`).

Once signed, set `win.publisherName` to the certificate's subject. `electron-updater` then rejects updates that aren't signed with that certificate.
