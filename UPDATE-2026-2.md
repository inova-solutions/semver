# Update 2026-2 (temporär)

> Arbeitsdokument für das allgemeine Update auf Branch `updates-2026-2`.
> Wird vor dem Merge gelöscht bzw. in README / AGENTS.md überführt.

## Entscheidungen (2026-12-15)

| #   | Entscheidung                                                                               | Begründung                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | **Node 24** als Mindestversion (`engines.node >=24`), CI nur noch auf 24.x                 | Neue Libs verlangen ≥22; Node 20 EOL; Node 24 ist aktuelles LTS                                                                             |
| E2  | **Paket wird vollständig ESM** (`"type": "module"`, `module`/`moduleResolution: nodenext`) | Fast alle Runtime-Deps sind ESM-only; sauberer Zielzustand ohne `require(esm)`/Transform-Krücken                                            |
| E3  | **Jest wird durch Vitest ersetzt**                                                         | Natives ESM in Jest ist experimentell; Vitest unterstützt ESM out of the box                                                                |
| E4  | **`ts-node` wird durch `tsx` ersetzt**                                                     | ts-node seit 12/2023 ohne Release und schlecht mit ESM; `tsx watch` ersetzt zudem `nodemon`                                                 |
| E5  | **TypeScript bleibt vorerst auf 5.9.x**                                                    | TS 7 (nativer Compiler): Tooling-Kompatibilität (Nx, typescript-eslint, Vitest) erst prüfen – separates Thema                               |
| E6  | **Release als neue Major-Version (2.0.0)**                                                 | ESM + Node 24 sind Breaking Changes für Nutzer                                                                                              |
| E7  | **Reihenfolge: Testabdeckung → Nx 24 + ESLint → Vitest**, danach tsx, ESM, Runtime-Majors  | Vitest zuerst als Sicherheitsnetz für die weiteren Schritte; `@nx/vitest` für Vitest 5 setzt Nx 24 voraus, und Nx 24 setzt ESLint ≥9 voraus |

## Ausgangslage

### Runtime-Dependencies (`packages/semver`)

| Paket                            | Ist    | Ziel   | Bemerkung                                                 |
| -------------------------------- | ------ | ------ | --------------------------------------------------------- |
| `chalk`                          | 4.1.2  | 6.0.1  | ESM-only, Node ≥22. Alternative: `node:util` `styleText`  |
| `commander`                      | 13.1.0 | 15.1.0 | ESM-only, Node ≥22.12                                     |
| `conventional-changelog-angular` | 7.0.0  | 9.4.1  | ESM-only                                                  |
| `conventional-commits-parser`    | 5.0.0  | 7.1.5  | ESM-only, **API-Änderung** (Parser-Klasse statt Funktion) |
| `env-ci`                         | 7.3.0  | 11.2.0 | ESM-only, 4 Majors                                        |
| `figlet`                         | 1.11.0 | 1.13.0 | Minor                                                     |
| `semver`                         | 7.7.4  | 7.8.6  | Minor                                                     |

### Dev-Dependencies (`packages/semver`)

| Paket           | Ist    | Ziel                  | Bemerkung                                                              |
| --------------- | ------ | --------------------- | ---------------------------------------------------------------------- |
| `@nx/devkit`    | 22.5.4 | 24.1.1                | mit Nx-Migration                                                       |
| `@types/semver` | 7.7.1  | 7.8.0                 |                                                                        |
| `execa`         | 5.1.1  | 10.2.1 oder entfernen | Nur in `lib/test/git-utils.ts`; prüfen, ob `node:child_process` reicht |

### Workspace-Tooling (Root)

| Paket                                                                   | Ist         | Ziel      | Bemerkung                                          |
| ----------------------------------------------------------------------- | ----------- | --------- | -------------------------------------------------- |
| `nx`, `@nx/eslint`, `@nx/eslint-plugin`, `@nx/js`, `@nx/workspace`      | 22.5.4      | 24.1.1    | via `nx migrate`                                   |
| `@nx/jest`                                                              | 22.5.4      | entfällt  | → `@nx/vitest` 24.1.1                              |
| `nx-cloud`                                                              | 19.1.0      | 19.1.5    |                                                    |
| `eslint`                                                                | 8.57.1      | 10.x      | **v8 ist EOL/deprecated**; Umstieg auf Flat Config |
| `@typescript-eslint/*`                                                  | 8.57.1      | 8.76.0    | ggf. Meta-Paket `typescript-eslint`                |
| `eslint-config-prettier`                                                | 10.1.8      | 10.2.0    |                                                    |
| `prettier`                                                              | 3.8.1       | 3.10.3    |                                                    |
| `typescript`                                                            | 5.9.3       | 5.9.x     | siehe E5                                           |
| `@types/node`                                                           | 25.5.0      | 24.x      | an Node-Mindestversion (E1) koppeln                |
| `tslib`                                                                 | 2.8.1       | 2.9.1     |                                                    |
| `jest`, `ts-jest`, `@types/jest`, `jest-environment-jsdom`, `jest-util` | 30.x / 29.x | entfallen | → `vitest` 5.x                                     |
| `ts-node`                                                               | 10.9.2      | entfällt  | → `tsx` 4.x                                        |
| `nodemon`                                                               | 3.1.14      | entfällt  | → `tsx watch`                                      |
| `@types/conventional-changelog-preset-loader`                           | –           | entfällt  | deprecated Stub, Paket wird nicht mehr genutzt     |

## Plan

Reihenfolge gemäss E7. Nach jeder Phase müssen Build, Lint und Tests grün sein.

### Phase 0 – Vorbereitung & Sicherheitsnetz

- [x] Branch `updates-2026-2` ab `main` (Stand `1.1.0-beta.19`)
- [x] AGENTS.md: Dry-Run-Abschnitt korrigiert (`011e06d`)
- [ ] Baseline festhalten: `nx run semver:build`, `:test`, `:lint` auf Ausgangsstand ausführen und Ergebnis notieren
- [ ] Testabdeckung messen, Lücken in kritischen Modulen (`git-helpers`, `release`, `last-version`, `next-version/**`, `conventional-changelog/**`, CLI-Commands) identifizieren
- [ ] Fehlende Regressionstests ergänzen (noch unter Jest, damit sie die Migration absichern)

### Phase 1 – Node 24 & Aufräumen

- [ ] `engines.node: ">=24"` in `packages/semver/package.json` (und Root)
- [ ] CI-Matrix in `ci.yml` und `ci-pr.yml` auf `[24.x]`
- [ ] `.nvmrc` mit `24` anlegen (optional)
- [ ] `@types/node` auf `^24`
- [ ] `tsconfig.base.json`: `lib` von `["es2017", "dom"]` auf `["es2024"]` (kein DOM nötig), `target` prüfen
- [ ] Unbenutzte Pakete entfernen: `@types/conventional-changelog-preset-loader`, `jest-environment-jsdom`, `jest-util`
- [ ] Unkritische Minor/Patch-Updates: `semver`, `figlet`, `@types/semver`, `tslib`, `prettier`, `eslint-config-prettier`, `nx-cloud`

### Phase 2 – Nx 22 → 24 + ESLint 8 → 10 (Flat Config)

Gekoppelt, weil `@nx/eslint` 24 ESLint ≥9 voraussetzt.

- [ ] `npm exec nx migrate 24.1.1`, `npm install`, `npm exec nx migrate --run-migrations`
- [ ] `@nx/devkit` in `packages/semver` nachziehen
- [ ] Flat Config: `@nx/eslint:convert-to-flat-config`; `.eslintrc.json` (Root + Paket) und `.eslintignore` → `eslint.config.mjs`
- [ ] `eslint` 10, `typescript-eslint` 8.76.x, `@eslint/js`; Regeln abgleichen
- [ ] Prüfen, ob `npx nx show projects` (in `lib/next-version/nx-helpers.ts`) unverändert funktioniert
- [ ] `migrations.json` danach entfernen

### Phase 3 – Jest → Vitest

- [ ] `@nx/vitest` + `vitest` 5 + `@vitest/coverage-v8` installieren, `test`-Target in `project.json` umstellen
- [ ] `vitest.config.ts` anlegen (Environment `node`, grosszügige Timeouts für Integrationstests mit echten Git-Repos/Nx-Workspaces, Coverage-Konfiguration)
- [ ] Specs migrieren: `jest.mock` → `vi.mock`, `jest.spyOn` → `vi.spyOn`, Vitest-Globals oder explizite Imports
- [ ] Spies auf Modul-Exports prüfen (`config.spec.ts` → `gitHelpers.getCurrentBranch`, `bump.cmd.spec.ts` → `lib.*`); falls nötig über `vi.mock` mit Factory lösen
- [ ] `tsconfig.spec.json` auf Vitest-Typen umstellen
- [ ] `jest.config.ts` (Root + Paket), `jest.preset.js`, `jest`, `ts-jest`, `@types/jest`, `@nx/jest` entfernen
- [ ] `lib/test/nx-utils.ts` nutzt `create-nx-workspace@16` – auf aktuelle Nx-Version anheben
- [ ] Testanzahl und Abdeckung mit Baseline aus Phase 0 vergleichen (darf nicht sinken)

### Phase 4 – ts-node → tsx

- [ ] Root-Skripte `start`, `last-version`, `next-version`, `bump` auf `tsx` umstellen
- [ ] `start`: `nodemon … ts-node …` → `tsx watch …`; `nodemon` entfernen
- [ ] CI-Publish-Schritt (`npm run bump`) läuft damit über tsx – verifizieren

### Phase 5 – ESM-Umstellung

- [ ] `"type": "module"` in `packages/semver/package.json`
- [ ] `tsconfig.lib.json` / `tsconfig.spec.json`: `module` + `moduleResolution` → `nodenext` (ersetzt veraltetes `node`/node10)
- [ ] Relative Imports mit `.js`-Endung versehen
- [ ] `import { version } from '../package.json'` → Import-Attribut `with { type: 'json' }` oder `createRequire`
- [ ] `preset-resolver.ts`: `require(presetName)` → `await import(presetName)` (Aufrufkette ist bereits async)
- [ ] Build-Output prüfen: `dist/packages/semver/cli/semver.js` mit Shebang, `bin`-Mapping intakt, `*.md`-Assets kopiert
- [ ] `exports`-Feld in `package.json` ergänzen (CLI + Library-Einstieg `lib/index.js`) – entscheiden
- [ ] Smoke-Test: `npm pack` im Dist-Ordner, Inhalt prüfen, global installieren und `semver --help` ausführen

### Phase 6 – Runtime-Dependencies (Majors)

- [ ] `chalk` 6 (oder Ersatz durch `node:util` `styleText` – entscheiden)
- [ ] `commander` 15
- [ ] `conventional-changelog-angular` 9
- [ ] `conventional-commits-parser` 7 – API-Anpassung in `lib/conventional-changelog/conventional-commits.ts`
- [ ] `env-ci` 11
- [ ] `execa` 10 oder durch `node:child_process` ersetzen

### Phase 7 – Abschluss

- [ ] Beide Lockfiles (Root + `packages/semver`) konsistent
- [ ] README: Node-Voraussetzung, ESM-Hinweis für Library-Nutzer
- [ ] AGENTS.md: Vitest, tsx, ESM, Node 24 nachführen
- [ ] Finale Checks: `nx run semver:build|test|lint`, `npm run next-version`, `npm run last-version`, `npm run bump -- --dry-run`
- [ ] Prettier + ESLint auf alle geänderten Dateien
- [ ] Diese Datei entfernen

## Major-Release (E6)

- semver berechnet den Bump aus Conventional Commits. Für 2.0.0 braucht **mindestens ein relevanter Commit** einen `BREAKING CHANGE:`-Footer bzw. `!` (z. B. `feat!: switch package to ESM and require Node 24`).
- **Achtung:** `chore`, `build`, `ci`, `refactor`, `test`, `docs`, `repo` stehen in `commitTypesToIgnore`. Ein `chore!:`- oder `build!:`-Commit löst **keinen** Major-Bump aus. Den Breaking-Commit daher als `feat!:` (oder `fix!:`) formulieren, am besten beim ESM-Commit (Phase 5).
- Nach dem Merge auf `main` entsteht `2.0.0-beta.1`; ob die Beta-Logik in `incrementPrerelease` (von `1.1.0-beta.x` aus) wirklich `2.0.0-beta.1` liefert, vorab mit `npm run next-version` prüfen und durch einen Test absichern.

## Offene Punkte / Risiken

- **Library-Nutzer:** Mit `require(esm)` können CJS-Nutzer das Paket weiterhin laden, solange kein Top-Level-`await` verwendet wird.
- **Nx-Versionslogik:** Integrationstests erzeugen echte Nx-Workspaces; nach der Nx-Migration besonders auf `next-version.nx.spec.ts` achten.
- **Eigene Commit-Presets** (`commitMessageFormat`) werden nach Phase 5 per `import()` geladen – CJS- und ESM-Presets testen.
- **TS 7** bewusst ausgeklammert (E5).

## Log

| Datum      | Schritt                                       | Ergebnis        |
| ---------- | --------------------------------------------- | --------------- |
| 2026-12-15 | Branch angelegt, AGENTS.md Dry-Run korrigiert | `011e06d`       |
| 2026-12-15 | Abhängigkeitsanalyse, Entscheidungen E1–E7    | dieses Dokument |
