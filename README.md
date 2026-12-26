# Luavi

A serverless demonstration of a drone flight preparation desk for Switzerland: mission drawing, swisstopo / FOCA
airspace analysis, Open category checks, 3D flight simulator, operator management and a SORA 2.5 assistant.

**This is not an operational tool.** It grants no authorisation and must not be used to decide a real flight.

## Getting started

```bash
npm install        # also copies the pinned libraries into site/app/vendor
npm start          # http://localhost:8123/
npm test           # rules engines, SORA, exports, backup
npm run test:e2e   # browser tests; every outside service is simulated
npm run lint       # ESLint and Prettier
npm run build      # dist/
```

`./deploy.ps1` tests, builds and publishes. It reads its target from `deploy.config.ps1`, which is not committed.

## Layout

| Path                      | Content                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `site/`                   | Exactly what is published: landing page, privacy page, service worker                   |
| `site/app/`               | The application: `index.html` (planner and Operations), `simulator.html`, `volume.html` |
| `site/app/js/planner/`    | Map, drawing, airspace analysis, deliverables                                           |
| `site/app/js/simulator/`  | Flight model, 3D simulator, pre-flight report, 3D volume                                |
| `site/app/js/operations/` | Operator rules engine, data model and screens                                           |
| `site/app/js/sora/`       | SORA 2.5 engine, wizard and dossier                                                     |
| `site/app/js/shared/`     | Translations, airspace layers, backup, event wiring                                     |
| `scripts/`                | Build, local server, vendoring, asset generation                                        |
| `tests/`                  | `unit/` (Node test runner) and `e2e/` (Playwright)                                      |
| `docs/`                   | Operator concept, addressed to Swiss authorities                                        |

The application is plain ES modules: no framework and no bundler. Third-party libraries are pinned in
`package.json` and served by the application itself.

## Principles

- A check that was not made is never shown as passed: an unreachable layer, a location outside Switzerland or an
  undeclared condition all read "to be verified".
- Airspace and weather answers are never cached.
- Sample data is fictitious and marked as such on screens and exports.
- Data stays in the browser (single-file backup, automatic copies in IndexedDB).

## Languages

The source is in English. The interface is available in English and French; the planner, landing page, checklist and
report also in German. The 3D views, the simulator and its report are in English only.

Translations live in `site/app/js/locales/`: `messages.js` holds messages looked up by id in three languages, and
`fr.js` translates the English texts of Operations and the SORA assistant. A unit test fails when a text has no French
translation. The French wording of the regulatory and SORA texts is the reference; the English wording still needs a
review by a domain expert.

## SORA sources

Tables are checked against the JARUS SORA Main Body 2.5 and the FOCA guidance FOCA-UAS-GM-SORA2.5. A domain expert
still has to verify: the applicability of standard scenarios and PDRAs in Switzerland, the ARC decision tree
(Figure 6, chosen by the user) and the requirements of Annexes B to E.

## Limits without a server

No accounts, no booking shared between pilots, no tamper-proof log.

## Licence

[MIT](LICENSE). Bundled libraries keep their own licences, listed in `site/privacy.html`.
