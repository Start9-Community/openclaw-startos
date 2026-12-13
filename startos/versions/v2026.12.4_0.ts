import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { migrateWithDoctor } from '../doctorMigration'

export const v_2026_12_4_0 = VersionInfo.of({
  version: '2026.12.4:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.12.2 to 2026.12.4.

**Cannot be rolled back.** Coming from 2026.11.10 or earlier, it also migrates the state database: back up first.

- Stop in the Web UI cancels the reply in progress, not a queued message.
- Signal: answer container approval prompts with a reaction; the plugin is updated for you.
- Updating from 2026.9.4 with the Codex plugin no longer fails.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.12.2 a 2026.12.4.

**No se puede revertir.** Si vienes de 2026.11.10 o anterior, además migra la base de datos de estado: haz antes una copia de seguridad.

- Detener en la interfaz web cancela la respuesta en curso, no un mensaje en cola.
- Signal: responde con una reacción a las solicitudes de aprobación de contenedores; el complemento se actualiza automáticamente.
- Actualizar desde 2026.9.4 con el complemento Codex ya no falla.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.12.2 auf 2026.12.4.

**Kann nicht rückgängig gemacht werden.** Von 2026.11.10 oder älter aus wird außerdem die Zustandsdatenbank migriert: vorher sichern.

- Stopp in der Weboberfläche bricht die laufende Antwort ab, nicht eine Nachricht in der Warteschlange.
- Signal: Container-Freigabeanfragen per Reaktion beantworten; das Plugin wird automatisch aktualisiert.
- Ein Update von 2026.9.4 mit dem Codex-Plugin schlägt nicht mehr fehl.

[Vollständige Versionshinweise](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.12.2 do 2026.12.4.

**Nie można cofnąć.** Przy przejściu z 2026.11.10 lub starszej wersji migruje też bazę danych stanu: najpierw wykonaj kopię zapasową.

- Zatrzymanie w interfejsie webowym anuluje trwającą odpowiedź, a nie wiadomość w kolejce.
- Signal: odpowiadaj reakcją na prośby o zatwierdzenie kontenera; wtyczka aktualizuje się automatycznie.
- Aktualizacja z 2026.9.4 z wtyczką Codex nie kończy się już błędem.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.12.2 vers 2026.12.4.

**Ne peut pas être annulée.** Depuis 2026.11.10 ou une version antérieure, elle migre aussi la base de données d'état : sauvegardez d'abord.

- Arrêter dans l'interface web annule la réponse en cours, pas un message en file d'attente.
- Signal : répondez par une réaction aux demandes d'approbation de conteneur ; le plugin est mis à jour automatiquement.
- La mise à jour depuis 2026.9.4 avec le plugin Codex n'échoue plus.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // Coming from 2026.12.2 there is no state to convert: the gateway starts
      // on that data as it is. What moves is the Signal plugin, which is
      // released with OpenClaw and pinned to it. Doctor brings it to the new
      // release, as upstream's updater does after replacing the package, and
      // the helper installs the pin when doctor did not.
      await migrateWithDoctor(effects)
    },
    // The 2026.12.4 Signal plugin requires OpenClaw 2026.12.4.
    down: IMPOSSIBLE,
  },
})
