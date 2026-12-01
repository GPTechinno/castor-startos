import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '0.1.3.104:0',
  releaseNotes: {
    en_US:
      'Initial release for StartOS: Castor from its main branch, 104 commits after v0.1.3 (c627d09), serving recent blocks and getutreexoproof.',
    es_ES:
      'Versión inicial para StartOS: Castor de su rama main, 104 commits después de v0.1.3 (c627d09), que sirve bloques recientes y getutreexoproof.',
    de_DE:
      'Erstveröffentlichung für StartOS: Castor aus seinem main-Zweig, 104 Commits nach v0.1.3 (c627d09), mit aktuellen Blöcken und getutreexoproof.',
    pl_PL:
      'Pierwsze wydanie dla StartOS: Castor z gałęzi main, 104 commity po v0.1.3 (c627d09), udostępniający ostatnie bloki i getutreexoproof.',
    fr_FR:
      'Version initiale pour StartOS : Castor de sa branche main, 104 commits après v0.1.3 (c627d09), qui sert les blocs récents et getutreexoproof.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
