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
| `nx-cloud`                                                              | 19.1.0      | entfällt  | Nx Cloud abgeschaltet (Phase 2)                    |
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
- [x] Baseline festhalten (siehe [Baseline](#baseline-2026-12-15))
- [x] Testabdeckung messen und Lücken identifizieren (siehe [Testabdeckung](#testabdeckung-baseline))
- [x] Fehlende Regressionstests ergänzen (noch unter Jest) – siehe [Regressionstests](#regressionstests-umgesetzt)
- [x] Flaky Timeouts beheben: `testTimeout: 60000` in `packages/semver/jest.config.ts` (in Phase 3 in die Vitest-Config übernehmen)

### Phase 1 – Node 24 & Aufräumen

- [x] `engines.node: ">=24"` in `packages/semver/package.json` (und Root)
- [x] CI-Matrix in `ci.yml` und `ci-pr.yml` auf `[24.x]`
- [x] `.nvmrc` mit `24` anlegen
- [x] `@types/node` auf `^24` (war `^25.5.0`)
- [x] `tsconfig.base.json`: `lib` von `["es2017", "dom"]` auf `["es2024"]` (kein DOM nötig); `target: esnext` bleibt
- [x] Unbenutzte Pakete entfernen: `@types/conventional-changelog-preset-loader`, `jest-environment-jsdom`, `jest-util`, zusätzlich `@types/figlet` (Stub, figlet bringt eigene Typen mit)
- [x] Unkritische Minor/Patch-Updates: `semver`, `figlet`, `@types/semver`, `tslib`, `prettier`, `eslint-config-prettier`, `nx-cloud`
- [x] `npm audit fix` (ohne `--force`) in beiden Lockfiles: Runtime-Kette `env-ci` → `execa@5` → `cross-spawn` war **critical** (7.0.3 → 7.1.2); Runtime jetzt 0 Findings. Verbleibend nur Dev-Tooling (Root: 35 moderate, 3 high; Paket: 3 moderate, 1 high) → mit Phase 2/3
- Hinweis: Prettier meldet 37 unformatierte Dateien – bereits mit 3.8.1 identisch, nicht Teil dieses Updates

### Phase 2 – Nx 22 → 24 + ESLint 8 → 10 (Flat Config)

Gekoppelt, weil `@nx/eslint` 24 ESLint ≥9 voraussetzt.

- [x] `nx migrate 24.1.1` (direkt 22 → 24), `npm install`, Migrationen über den neuen Nx-24-Ablauf (`nx migrate --run-id=…`, Runbook mit Validierung pro Schritt; Nx committet jeden Schritt selbst als `chore: [nx migration] …`). Ergebnis: 38 angewendet, 3 übersprungen, 0 offen
- [x] `typescript` bleibt auf **5.9.3** (E5): `nx migrate` wollte 6.0.3, der ganze Nx-24-Stack akzeptiert aber `^5.8`. Die TS-6-Migration (`ignoreDeprecations: "6.0"`, `types: ["*"]`) wurde verworfen, da TS 5.9 sie mit TS5103 ablehnt → bei einem späteren TS-6-Update nachholen
- [x] `@nx/devkit` in `packages/semver` auf `^24.1.1` (nur Typ-Import in `lib/test/nx-utils.ts`)
- [x] Flat Config: `.eslintrc.json` (Root + Paket) und `.eslintignore` → `eslint.config.mjs`; die explizit gesetzten Regeln (`no-floating-promises`, `enforce-module-boundaries`) bleiben aktiv
- [x] `eslint` 10.9.1, `typescript-eslint` 8.76.0 (gepinnt), `@eslint/js` 10.0.1
- [x] Neue Recommended-Regel `no-useless-assignment` fand eine echte Stelle (`lastSemverTag`, `let tags = []`) → Code korrigiert, Regel aktiv
- [x] Entfernte Executors `@nx/eslint:lint` und `@nx/jest:jest` → inferierte Targets über `@nx/eslint/plugin` und `@nx/jest/plugin` in `nx.json`; Lint läuft vom Workspace-Root und prüft zusätzlich `packages/semver/eslint.config.mjs`
- [x] `npx nx show projects` (in `lib/next-version/nx-helpers.ts`) läuft in den Tests gegen erzeugte Nx-16-Workspaces → unverändert grün
- [x] `migrations.json` und `tools/ai-migrations/` entfernt
- [x] Nx Cloud abgeschaltet: `tasksRunnerOptions` (Runner + Token, Token laut Cloud-Interface ohnehin ungültig) und die veralteten `npmScope`/`cli.defaultCollection` aus `nx.json` entfernt, `neverConnectToCloud: true`, `nx-cloud` deinstalliert; `build` per `targetDefaults.build.cache` weiter lokal gecacht. `NX_NO_CLOUD=true` ist nicht mehr nötig. `affected.legacy: true` stammt aus der Migration (bisheriges Verhalten)

### Phase 3 – Jest → Vitest

- [x] `@nx/vitest` 24.1.1 + `vitest` 5.1.2 + `@vitest/coverage-v8` 5.1.2; `test`-Target per Plugin `@nx/vitest` inferiert (`testMode: run`, sonst startet es lokal im Watch-Modus)
- [x] `vitest.config.mts`: Environment `node`, Pool `forks` (Tests nutzen `process.chdir`), `testTimeout`/`hookTimeout` 60 s, Coverage v8 nach `coverage/packages/semver`
- [x] Specs migriert (Skript): `jest.*` → `vi.*`, explizite Imports aus `vitest`, `jest.setTimeout` → `vi.setConfig`; `beforeEach(() => spy)` in Block-Bodies umgeschrieben (Vitest würde den Rückgabewert als Teardown aufrufen)
- [x] Spies auf Modul-Exports funktionieren unter Vitest unverändert (Code ist noch CJS) → in Phase 5 (ESM) erneut geprüft: funktionieren weiterhin
- [x] `tsconfig.spec.json`/`tsconfig.json`: Typen `node` (explizite Imports statt Globals), Spec-`module` `esnext` (für `import.meta` in der Vitest-Config)
- [x] `jest.config.ts` (Root + Paket), `jest.preset.js`, `jest`, `ts-jest`, `@types/jest`, `@nx/jest` entfernt; VS-Code-Empfehlung `vscode-jest-runner` → `vitest.explorer`
- [x] Nx-Integrationstests laufen gegen **zwei Workspaces**: Nx 24 (`next-version.nx.spec.ts`, npm-Workspaces, Projekte `@inova/lib-a` in `packages/lib-a`) und Nx 16 (`next-version.nx16.spec.ts`, Projekte `lib-a` in `lib-a`). Gemeinsame Tests in `lib/test/nx-workspace-suite.ts`; zwei Dateien, damit sie parallel laufen (Suite ~5 min statt ~7). **Nx 16 ist zum Ausbau markiert** (ca. Ende 2027, dann in den Release Notes „kompatibel mit Nx >= 24“)
- [x] Testanzahl und Abdeckung: **184 Tests grün** (kein Test inhaltlich geändert). Abdeckung gesamt 77,8 % Statements, weil Vitest per `coverage.include` auch die nur im Subprozess laufenden CLI-Dateien zählt. Vergleichbar (nur `lib/`): Statements 88,9 % (Jest 89,3), Branches 84,0 (78,8), Functions 94,6 (94,4), Lines 89,7 (90,0)

### Phase 4 – ts-node → tsx

- [x] Root-Skripte `start`, `last-version`, `next-version`, `bump` auf `tsx` 4.23.16 umgestellt (`tsx --tsconfig ./packages/semver/tsconfig.lib.json …`); E2E-Tests starten das CLI mit `node --import tsx` (`TSX_TSCONFIG_PATH`)
- [x] `start`: `tsx watch …`; `ts-node` und `nodemon` entfernt
- [x] CI-Publish-Schritt (`npm run bump`) läuft damit über tsx: `bump` ist in den E2E-Tests über tsx abgedeckt (echter Lauf, `--dry-run`, PR); `npm run last-version` und `--help` lokal geprüft. Echter CI-Lauf erst nach dem Merge
- [x] Dabei gefunden: B10 (`last-version -c <channel> --workspace nx` scheitert auf Feature-Branches) → behoben

### Phase 5 – ESM-Umstellung

- [x] `"type": "module"` in `packages/semver/package.json`
- [x] `module` + `moduleResolution` → `nodenext` (in `tsconfig.base.json`; die Overrides `commonjs`/`esnext` in `tsconfig.lib.json`/`tsconfig.spec.json` entfernt), `target` `es2024`
- [x] **TypeScript 6.0.3**: kein `ignoreDeprecations`; `baseUrl` und das ungenutzte `paths`-Mapping (zeigte auf nicht existierendes `src/index.ts`) entfernt; geänderte Defaults bewusst auf das bisherige Verhalten gesetzt (`strict: false`, `noUncheckedSideEffectImports: false`; `types` und `rootDir` waren schon explizit). `strict` einschalten wäre ein eigenes Thema. Alle Peers akzeptieren TS 6 (`npm ls` ohne invalid)
- [x] Unbenutztes `tools/tsconfig.tools.json` (Rest aus dem Nx-Template, `target es5`) entfernt
- [x] Relative Imports mit `.js`-Endung versehen (Skript, 114 Specifier)
- [x] `package.json`-Import → `import packageJson from '../package.json' with { type: 'json' }`
- [x] `figlet`: nur noch Default-Export unter ESM → `figlet.textSync(…)` (der Named-Import ging nur über die CJS-Interop)
- [x] `preset-resolver.ts`: `require(presetName)` → `await import(…)`; absolute Pfade als `file://`-URL (Windows); `default` wird bis zu zweimal ausgepackt (CJS `module.exports` landet unter `default`). CJS-, ESM-, Callback- und `{ default }`-Presets weiterhin getestet
- [x] `cli-utils.ts`: `import.meta.dirname` / `import.meta.resolve('tsx')` statt `__dirname` / `require.resolve`
- [x] Build-Output geprüft: `dist/packages/semver/cli/semver.js` mit Shebang, ESM-Syntax, Import-Attribut erhalten, `bin`-Mapping intakt, README kopiert, keine `tslib`-Importe
- [x] `exports`-Feld: `.` → `lib/index.js` (+ Typen), `./lib` → derselbe Einstieg (Kompatibilität mit 1.x, als veraltet dokumentiert) und `./package.json`; das CLI bleibt über `bin` erreichbar. Andere Pfade ins Paket (`@inova/semver/lib/git-helpers` …) sind nicht mehr möglich
- [x] `main`/`types` zeigen auf `lib/index` statt auf das CLI (Build-Option `main` in `project.json`). Vorher lud `require('@inova/semver')` das CLI, und Clients mit `moduleResolution: node` bekamen dessen Typen
- [x] Client-Check Frontend_00 (`tools/build-helper` importiert `@inova/semver/lib`, läuft mit tsx, `moduleResolution: node`; CLI mit `-f -w nx -t app`): nachgestellt mit TS 5.9.3 / tsx 4.23.15 → `@inova/semver/lib` und `@inova/semver` laufen und typprüfen (`node`, `nodenext`, `bundler`); **keine Code-Änderung nötig**, nur Update auf `^2.0.0`. Ohne Alias wäre der Build-Helper zur Laufzeit gescheitert (`ERR_PACKAGE_PATH_NOT_EXPORTED`), trotz grüner Typprüfung
- [x] Smoke-Test: `npm pack` im Dist-Ordner, in leeres Projekt installiert: `npx semver --help`, `next-version -o json` mit `feat:`-Commit (lädt Angular-Preset → `1.0.0-beta.2`), Library per `import` und per `require` (`require(esm)`) geladen
- [x] Entscheid E2E-Tests: laufen weiter **aus den Quellen über tsx** (schnell, ohne Build-Abhängigkeit im Test-Target); der gebaute `dist`-Output ist über den Smoke-Test abgedeckt
- [x] **196 Tests grün**, Lint und Typecheck grün; `npm run next-version`/`last-version` verhalten sich wie vor der Umstellung

### Phase 6 – Runtime-Dependencies (Majors)

- [x] `chalk` entfernt → `node:util` `styleText` (Entscheid 2026-12-15). Aufrufe über `style()` in `lib/logger.ts`, weil `styleText` anders als chalk bei `undefined` wirft (z. B. noch kein Tag)
- [x] `commander` 13 → 15: keine Code-Änderung
- [x] `conventional-changelog-angular` 7 → 9: neue Preset-Form `{ parser, whatBump, … }` statt `parserOpts`/`recommendedBumpOpts`; `createPreset(config)` hat einen Parameter und wurde vom Loader als Callback-Preset behandelt (hätte endlos gewartet). Loader unterstützt jetzt beide Formen (`presetWhatBump`/`presetParserOptions`), eigene Presets alter Form laufen weiter; neue Tests
- [x] `conventional-commits-parser` 5 → 7: `sync()` → `new CommitParser(opts).parse()`. **Verhaltensänderung abgefangen:** v7 erkennt `BREAKING CHANGE:` nur am Zeilenanfang (eingerückte Footer → 0 statt 1 Note, gefunden durch zwei `next-version`-Tests). Das v5-Muster bleibt per `notesPattern` aktiv, solange das Preset kein eigenes mitbringt (`withLegacyNotesPattern`); Tests für eingerückte und Squash-Footer
- [x] `feat!:` mit Angular 9 erneut geprüft: wird weiterhin **nicht** als Breaking erkannt (B2 unverändert, `headerPattern` ohne `!`)
- [x] `env-ci` 7 → 11: keine Code-Änderung (`@types/env-ci` passt weiter)
- [x] `execa` 5 → 10 (nur Tests): Named Import `{ execa }`; Test-Helfer nutzen einen eigenen Optionstyp `{ cwd }`
- [x] **Client-Kompatibilität (tsx/CJS):** `conventional-commits-parser` 7 und `conventional-changelog-angular` 9 exportieren nur eine `import`-Bedingung. Clients, die die Library aus CommonJS über tsx laden (Frontend_00 `tools/build-helper`), brachen beim statischen Import ab (`ERR_PACKAGE_PATH_NOT_EXPORTED`), weil tsx dabei mit `require` auflöst; reines Node (`require(esm)`) war nicht betroffen. Parser wird jetzt per `import()` geladen (Preset war es schon). Nachgestellter Client geprüft: tsx CJS und ESM, `require`, Typprüfung, `nextVersion`
- [x] Runtime-Audit: 0 Findings; Lint, Build und Typecheck grün; **201 Tests grün**

### Phase 7 – Abschluss

- [ ] Beide Lockfiles (Root + `packages/semver`) konsistent
- [ ] README: Node-Voraussetzung, ESM-Hinweis für Library-Nutzer
- [ ] AGENTS.md: Vitest, tsx, ESM, Node 24 nachführen
- [ ] Finale Checks: `nx run semver:build|test|lint`, `npm run next-version`, `npm run last-version`, `npm run bump -- --dry-run`
- [ ] Prettier + ESLint auf alle geänderten Dateien
- [ ] Diese Datei entfernen

## Major-Release (E6)

- semver berechnet den Bump aus Conventional Commits. Für 2.0.0 braucht **mindestens ein relevanter Commit** einen **`BREAKING CHANGE:`-Footer**.
- **`!` allein reicht nicht:** Das Angular-Preset (v7) erkennt `feat!:` nicht. Der Header wird nicht geparst, der Commit zählt als Patch (durch Tests belegt, siehe `conventional-commits.spec.ts`). Nach dem Update auf `conventional-changelog-angular` 9 erneut prüfen.
- **Merge per Squash-Commit:** Auf `main` zählt nur die Squash-Message; die Commits auf diesem Branch sind dafür irrelevant. Die Message muss daher z. B. lauten:

  ```text
  feat: update 2026-2 (ESM, Node 24, Nx 24, Vitest)

  BREAKING CHANGE: package is ESM-only and requires Node >= 24.
  `--output json` now prints valid JSON; in JSON mode log lines go to stderr.
  ```

  Ohne Footer ergeben `feat: update` **und** `feat!: update` nur `1.1.0-beta.20` (Beta-Zähler, da `1.1.0` noch nicht stabil released ist).

- **Achtung:** `chore`, `build`, `ci`, `refactor`, `test`, `docs`, `repo` stehen in `commitTypesToIgnore`. Ein `refactor:`-Commit mit `BREAKING CHANGE:`-Footer löst **keinen** Major-Bump aus.
- Das Szenario dieses Repos (main auf `1.1.0-beta.19`, erstes Stable `1.0.0` aus `releases/1.1.0`) ist in `next-version.spec.ts` abgebildet: mit Footer → `2.0.0-beta.1`.

### Breaking Changes für Clients (Changelog)

| Änderung                                                                                                                                                                                                  | Betroffen                                                                                       | Nicht betroffen                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Paket ist ESM-only, Node >= 24; `exports`-Feld erlaubt nur noch `@inova/semver` und `@inova/semver/lib` (veraltet); Imports einzelner Dateien wie `@inova/semver/lib/git-helpers` sind nicht mehr möglich | Nutzer mit älterem Node; CJS-Nutzer der Library-API ohne `require(esm)`                         | CLI-Nutzer auf Node 24                                                              |
| `--output json` (`next-version`, `last-version`, `bump`) gibt echtes JSON (`JSON.stringify`, 2 Leerzeichen) statt `util.inspect`-Format aus                                                               | Clients, die die bisherige Ausgabe per Regex/`grep` (z. B. `version: '…'`) oder `eval` auslesen | `-f/--outputFile` (war schon JSON), Ausgabe ohne `-o json`, Exit-Codes, Library-API |
| Im JSON-Modus gehen Debug-, Info- und Warnzeilen auf **stderr**; stdout enthält nur das JSON-Dokument                                                                                                     | Clients, die Warnungen bei `-o json` auf stdout erwarten                                        | –                                                                                   |
| Fehlermeldungen des CLI (z. B. unbekannter Branch, Git-Version) gehen immer auf **stderr** (Exit-Code unverändert 1)                                                                                      | Clients, die Fehlertexte auf stdout auswerten                                                   | Auswertung über Exit-Code                                                           |

## Baseline (2026-12-15)

Umgebung: Node 24.22.1, Git 2.56.1 (Windows), Stand `f1506c9`.

| Target                | Ergebnis                                                         |
| --------------------- | ---------------------------------------------------------------- |
| `nx run semver:build` | grün                                                             |
| `nx run semver:lint`  | grün                                                             |
| `nx run semver:test`  | 8 Suites, **95 Tests grün**, ~170 s                              |
| `:test` mit Coverage  | 2. Lauf: **2 Tests rot wegen Timeout** (Jest-Default 5 s), flaky |

Flaky (Timeout 5 s, durch Coverage-Instrumentierung und Git unter Windows):

- `git-helpers.spec.ts` › `isBranchUpToDate › false`
- `last-version.spec.ts` › `versions should be undefined if no tag vor requested channel`

→ Integrationstests brauchen einen höheren Timeout (in Vitest-Config global setzen, z. B. 30 s).

Hinweis: Nx Cloud meldete lokal `401 Invalid Credentials`; seit Phase 2 ist Nx Cloud abgeschaltet.

### Testabdeckung (Baseline)

Gesamt: **Statements 67 %, Branches 64 %, Functions 75 %, Lines 68 %**.
Nicht erfasst ist Code, der in Subprozessen läuft (z. B. in erzeugten Nx-Workspaces).

| Datei                                                | Stmts | Branch | Ungetestet (wesentlich)                                                                     |
| ---------------------------------------------------- | ----: | -----: | ------------------------------------------------------------------------------------------- |
| `cli/semver.ts`                                      |     0 |      0 | Programmstart, Git-Versionscheck, Hilfe-Ausgabe, Fehlerbehandlung/Exit-Code                 |
| `cli/commands/last-version.cmd.ts`                   |     0 |      0 | komplett                                                                                    |
| `cli/commands/list.cmd.ts`                           |     0 |      0 | komplett                                                                                    |
| `cli/commands/next-version.cmd.ts`                   |    29 |      0 | `handleCommand`, Optionen-Parsing                                                           |
| `cli/commands/bump.cmd.ts`                           |    95 |     70 | nur Dry-Run-Warnung (mit gemockter Lib)                                                     |
| `lib/conventional-changelog/preset-resolver.ts`      |    56 |     48 | Callback-Presets, Scoped-/Vollnamen, absolute Pfade, Fehler bei fehlendem/ungültigem Preset |
| `lib/last-version.ts`                                |    47 |     50 | `lastVersionNx` komplett                                                                    |
| `lib/release.ts`                                     |    65 |     58 | `bumpNxProjects`, Nx-`package.json`-Pfade (`packages/`, `libs/`, `dist/`)                   |
| `lib/git-helpers.ts`                                 |    78 |     63 | `getGitVersion`/`parseGitVersion`, `isPr` (echte env-ci-Logik), Detached-HEAD-Fallbacks     |
| `lib/next-version/nx-helpers.ts`                     |    72 |     67 | `projectType`-Filter (`app`/`lib`)                                                          |
| `lib/next-version/semver-helpers.ts`                 |    86 |     89 | Fehlerpfade (ungültige Semver)                                                              |
| `lib/config.ts`                                      |    79 |     67 | echtes Lesen von `.semver.json` (immer gemockt)                                             |
| `lib/conventional-changelog/conventional-commits.ts` |    91 |     72 | Fehlerpfade von `git log`                                                                   |
| `lib/next-version/next-version.ts`                   |    99 |     95 | –                                                                                           |

**Befund:** Die Versionsberechnung (`next-version`, `semver-helpers`) ist sehr gut abgedeckt. Die Schichten, die das Update am stärksten trifft, sind kaum getestet:

- **CLI** (commander 15, chalk 6, figlet, ESM-JSON-Import, Shebang/`bin`) → praktisch 0 %.
- **Preset-Loading** (`require` → `import()` in Phase 5) → 56 %.
- **env-ci** (11.x, 4 Majors) → `isPr` wird in allen Tests gemockt, Detached-HEAD-Fallback über env-ci ungetestet.
- **Nx-Pfade** (Nx-Migration) → `lastVersionNx`, `bumpNxProjects` ungetestet.
- **Major-Release (E6):** Breaking Changes werden nur per `BREAKING CHANGE:`-Footer getestet, nicht per `feat!:`.

**Migrationsrisiko Mocks:** Mehrere Specs spionieren Modul-Exports aus (`jest.spyOn(gitHelpers, 'isPr')`, `jest.spyOn(logger, 'warn')`, `jest.spyOn(lib, …)`). Das funktioniert nur, weil der Code CJS ist; nach der ESM-Umstellung brechen diese Spies. In Phase 3 daher gleich auf `vi.mock` umstellen bzw. env-gesteuert testen.

### Regressionstests (umgesetzt)

Ergebnis: **11 Suites, 179 Tests grün** (vorher 8 / 95), ~250 s.
Abdeckung: **Statements 89 %, Branches 79 %, Functions 94 %, Lines 90 %** (vorher 67 / 64 / 75 / 68).
Die CLI-Dateien laufen im E2E-Test als Subprozess und erscheinen daher nicht in der Messung.

Neue Test-Helfer:

- `lib/test/cli-utils.ts` – `runCli()` startet das CLI als Subprozess (seit Phase 4 über tsx aus den Quellen). **Einzige Stelle**, die bei einer Änderung des CLI-Starts angepasst werden muss.
- `lib/test/env-utils.ts` – `ciFreeEnv()` / `withEnv()` entfernen CI-Variablen, damit Tests lokal und in der CI gleich laufen.

Ursprünglicher Plan (alle Punkte umgesetzt):

1. **CLI-End-to-End** (neue Spec, CLI als Subprozess in temporärem Git-Repo):
   `--help` (Exit 0, Banner), `next-version -o json`, `last-version -c beta -o json`, `list -a` / `list -b` / beide → Fehler, `bump --dry-run` (keine Tags/Commits), unbekannter Branch → Exit 1 mit Meldung, `-f` schreibt Output-Datei.
   Läuft seit Phase 4 mit `tsx` aus den Quellen; der `dist`-Output ist über den `npm pack`-Smoke-Test (Phase 5) abgedeckt.
2. **Preset-Resolver:** `angular`, `conventional-changelog-angular`, Scoped-Name, absoluter Pfad auf lokales CJS-Preset und ESM-Preset (`.mjs`), Callback-Preset, fehlendes Preset → Fehlermeldung mit `cause`, Export ist keine Funktion → Fehler.
3. **Conventional Commits:** `feat!:` und `fix!:` → major; Commits mit ignorierten Typen (`chore!:`) → kein Bump; Begründungstext (`reason`).
4. **env-ci / PR-Erkennung:** `isPr()` mit echten Umgebungsvariablen (GitHub Actions `GITHUB_EVENT_NAME=pull_request`, Azure DevOps `SYSTEM_PULLREQUEST_PULLREQUESTID`), Detached HEAD mit Branch aus CI-Umgebung.
5. **Git-Version:** `parseGitVersion` für typische Ausgaben (`git version 2.56.1.windows.2`, Apple Git), Fehler bei unparsbarem Output.
6. **Nx-Pfade:** `lastVersion` mit `workspace: 'nx'`; `release` mit `workspace: 'nx'` bumpt `packages/<lib>/package.json` und `dist/…/package.json`; `projectType`-Filter. In bestehende `next-version.nx.spec.ts`-Umgebung integrieren (Workspace-Erzeugung ist teuer).
7. **Kleinkram:** `semver-helpers`-Fehlerpfade, echtes Lesen von `.semver.json`.

### Gefundene Bugs und Auffälligkeiten

| #   | Befund                                                                                                                                                                                                                                                                                                                                                                      | Status                                                                                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `semver next-version` stürzt in PR-Builds ab (`TypeError: Cannot read properties of null (reading 'versions')`, Exit 1)                                                                                                                                                                                                                                                     | **behoben** in `next-version.cmd.ts`, E2E-Test                                                                                                                                                                                                                                         |
| B2  | `feat!:` wird vom Angular-Preset nicht erkannt → nur Patch; `chore!:`/`build!:` werden dadurch nicht ignoriert, sondern als Patch gezählt                                                                                                                                                                                                                                   | Verhalten in Tests festgehalten; nach Preset-Update prüfen                                                                                                                                                                                                                             |
| B3  | Unter Windows fehlt `[skip ci]` im Release-Commit: `git commit -m "…"` via `execSync` läuft über `cmd.exe` und schneidet am Zeilenumbruch ab                                                                                                                                                                                                                                | **behoben**: alle schreibenden git-Aufrufe (`tag`, `commit`, `push`) per `execFileSync` ohne Shell; Tests prüfen `[skip ci]` auf allen Plattformen                                                                                                                                     |
| B4  | `--output json` gibt kein JSON aus, sondern `util.inspect`-Format (`console.log(ctx)`)                                                                                                                                                                                                                                                                                      | **behoben** (Major): `JSON.stringify`, Logs im JSON-Modus und Fehler auf stderr; E2E-Tests parsen stdout                                                                                                                                                                               |
| B5  | Ohne Befehl beendet commander mit Exit 1 und Hilfe auf stderr; der `console.clear()`/`outputHelp()`-Zweig in `cli/semver.ts` ist toter Code                                                                                                                                                                                                                                 | offen, kosmetisch                                                                                                                                                                                                                                                                      |
| B6  | `--projectType lib`: `nx show projects --pattern=*-lib` filtert mit Nx 16 nicht, im Code wird nur nach `app` nachgefiltert                                                                                                                                                                                                                                                  | Verhalten festgehalten; filtert auch mit Nx 24 nicht (Tests für beide Workspaces)                                                                                                                                                                                                      |
| B7  | `getOrigin()` in `git-helpers.ts` gibt nichts zurück und wird nirgends verwendet                                                                                                                                                                                                                                                                                            | offen; entfernen                                                                                                                                                                                                                                                                       |
| B8  | Nx-Workspaces ab Nx 20 (TS-Solution/npm-Workspaces) benennen Projekte nach dem Paketnamen (`@org/lib-a`). `bump` sucht dann `packages/@org/lib-a/package.json` → Version wird **stillschweigend nicht** angehoben (nur Tag). Pfad sollte über `nx show project <name> --json` (`root`) ermittelt werden. Gefunden beim Versuch, Tests auf `create-nx-workspace@24` zu heben | **behoben**: Projektordner via `nx show project <name> --json` (`root`), angehoben werden `<root>/package.json` und `dist/<root>/package.json`. Betraf auch Nx-16-Workspaces mit Projekten im Root (`lib-b/`); der alte Test hatte die Datei künstlich unter `packages/lib-b` angelegt |
| B9  | `nx show projects` liefert ab Nx 24 **JSON statt einer Zeile pro Projekt**, wenn Nx einen KI-Agenten erkennt (`CLAUDECODE`, `AI_AGENT` …). semver hielt dann das ganze Array für einen Projektnamen (Tags wie `["@inova/lib-b"]/1.0.0`)                                                                                                                                     | **behoben**: immer `--json` anfordern und parsen; Fehler bei unerwarteter Ausgabe                                                                                                                                                                                                      |
| B10 | `last-version --channel <c> --workspace nx` ignorierte den Branch nur für die Hauptversion; für die Nx-Projekte wurde der Kanal weiter aus dem Branch bestimmt → „branch not recognized“ auf Feature-Branches (u. a. `npm run last-version` in diesem Repo)                                                                                                                 | **behoben** (`ignoreBranch` auch für Nx-Projekte); Test in der Nx-Suite                                                                                                                                                                                                                |

## Offene Punkte / Risiken

- **Library-Nutzer:** Mit `require(esm)` können CJS-Nutzer das Paket weiterhin laden, solange kein Top-Level-`await` verwendet wird.
- **Nx-Versionslogik:** Integrationstests erzeugen echte Nx-Workspaces; nach der Nx-Migration besonders auf `next-version.nx.spec.ts` achten.
- **Eigene Commit-Presets** (`commitMessageFormat`) werden seit Phase 5 per `import()` geladen – CJS- und ESM-Presets sind getestet.
- **TS 7** bewusst ausgeklammert (E5).

## Log

| Datum      | Schritt                                                                                                             | Ergebnis                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 2026-12-15 | Branch angelegt, AGENTS.md Dry-Run korrigiert                                                                       | `011e06d`                                             |
| 2026-12-15 | Abhängigkeitsanalyse, Entscheidungen E1–E7                                                                          | dieses Dokument                                       |
| 2026-12-15 | Regressionstests, Fix B1, Timeout                                                                                   | 179 Tests grün                                        |
| 2026-12-15 | Fix B4: echtes JSON bei `--output json`                                                                             | `6f747a3`                                             |
| 2026-12-15 | Fix B3: git ohne Shell (`[skip ci]` unter Windows)                                                                  | 184 Tests grün                                        |
| 2026-12-15 | Phase 1: Node 24 & Aufräumen                                                                                        | 184 Tests grün                                        |
| 2026-12-15 | Phase 2: Nx 24, ESLint 10 Flat Config                                                                               | 184 Tests grün                                        |
| 2026-12-15 | Nx Cloud abgeschaltet                                                                                               | `4e202d3`                                             |
| 2026-12-15 | Phase 3: Jest → Vitest                                                                                              | 184 Tests grün                                        |
| 2026-12-15 | Fix B8/B9, Nx-Tests gegen Nx 16 + Nx 24                                                                             | 194 Tests grün                                        |
| 2026-12-15 | Phase 4: tsx, Fix B10                                                                                               | 196 Tests grün                                        |
| 2026-12-15 | Test-Workspaces aus npm-Registry-Snapshot (`NPM_REGISTRY_SNAPSHOT`, npm `before`), dokumentiert in README/AGENTS.md | Nx-Specs grün trotz kaputtem `@babel/core@7.29.20`    |
| 2026-12-15 | Phase 5: ESM, TypeScript 6, `exports`, `npm pack`-Smoke-Test                                                        | 196 Tests grün                                        |
| 2026-12-15 | `exports`-Alias `./lib`, `main`/`types` → `lib/index`; Client-Check Frontend_00                                     | Build-Helper und CLI des Clients laufen ohne Änderung |
