import { VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '2026.12.13:1',
  releaseNotes: {
    en_US: 'Updates Node.js to 26.15.1 with security fixes.',
    es_ES: 'Actualiza Node.js a 26.15.1 con correcciones de seguridad.',
    de_DE: 'Aktualisiert Node.js auf 26.15.1 mit Sicherheitskorrekturen.',
    pl_PL: 'Aktualizuje Node.js do wersji 26.15.1 z poprawkami bezpieczeństwa.',
    fr_FR: 'Met à jour Node.js vers 26.15.1 avec des correctifs de sécurité.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: async ({ effects }) => {},
  },
})
