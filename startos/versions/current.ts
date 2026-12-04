import { IMPOSSIBLE, T, VersionInfo } from '@start9labs/start-sdk'
import {
  SIGNAL_PLUGIN,
  upgradeSignalPluginForUpdate,
} from '../actions/configureSignal'
import {
  SIMPLEX_PLUGIN,
  upgradeSimplexPluginForUpdate,
} from '../actions/configureSimplex'
import { i18n } from '../i18n'
import { moveSimplexToProxy } from '../simplex'
import {
  heartbeatHasPrompt,
  markSnapshotAutomation,
} from '../snapshotAutomation'
import {
  doctorNeedsUpdateRepair,
  doctorPluginLoadFailures,
  updateRepairJsonFailure,
} from '../doctorOutput'
import { DOCTOR_TIMEOUT_MS, runOpenclawCliStopped } from '../utils'

// A migration cannot submit a channel's action, so it upgrades the plugin itself.
const pluginUpgrades: Record<string, (effects: T.Effects) => Promise<boolean>> =
  {
    [SIMPLEX_PLUGIN.id]: upgradeSimplexPluginForUpdate,
    [SIGNAL_PLUGIN.id]: upgradeSignalPluginForUpdate,
  }

export const current = VersionInfo.of({
  version: '2026.11.10:1',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.9.4 to 2026.11.10 and adds a Signal channel.

**Highlights**

- Steer a running conversation without stopping it, edit queued messages, and take over the agent's browser from the Web UI.
- Share, archive, snooze and search conversations; drafts and unfinished replies survive reloads and gateway restarts.
- Your agent can search installed skills, you can add agents from ClawHub templates, and subagent results arrive across gateway restarts.
- New models, including Claude Opus 5.5 and Haiku 5.5, GPT-6 Sol and Luna, and Grok 4.7.
- Lower memory use at startup, and safer updates with verified backups and recovery.

**Before you update**

- **This update migrates OpenClaw's state database and cannot be rolled back.** Back up the service first.
- Heartbeat is retired: the daily server-snapshot heartbeat becomes an ordinary automation, listed under Automations.
- Tasks and TaskFlow are removed; use subagents, automations or background processes instead.
- Group chats now answer every accepted request; set \`agents.defaults.silentReply.group\` to \`"allow"\` to keep optional replies.

**StartOS package**

- New **Configure Signal** action: chat with your agent over Signal through the Signal Messenger Bridge service (0.101:2 or later).
- Fixes the SimpleX channel, which failed with an authentication error on StartOS 0.4.1. Update SimpleX Websocket Bridge to 7.0.2:3 first; the SimpleX plugin is updated to 2.2.0 for you.
- SecretRefs in \`openclaw.json\` (gateway password, provider API keys, Telegram bot token) are no longer stripped on restart.
- Connect Telegram keeps the stored bot token when the field is left blank; Configure AI Provider keeps keys and model rows you added to a local backend.
- The gateway no longer runs with \`--verbose\`, so its logs are at the normal info level.
- Fixes updates that stopped when a configured plugin package, such as Codex, needed OpenClaw's update repair before doctor could finish.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.9.4 a 2026.11.10 y añade un canal de Signal.

**Novedades**

- Dirige una conversación en curso sin detenerla, edita los mensajes en cola y toma el control del navegador del agente desde la interfaz web.
- Comparte, archiva, pospone y busca conversaciones; los borradores y las respuestas sin terminar sobreviven a recargas y reinicios del gateway.
- Tu agente puede buscar entre las skills instaladas, puedes añadir agentes desde plantillas de ClawHub y los resultados de los subagentes llegan aunque el gateway se reinicie.
- Nuevos modelos, entre ellos Claude Opus 5.5 y Haiku 5.5, GPT-6 Sol y Luna, y Grok 4.7.
- Menor uso de memoria al arrancar y actualizaciones más seguras con copias de seguridad verificadas y recuperación.

**Antes de actualizar**

- **Esta actualización migra la base de datos de estado de OpenClaw y no se puede revertir.** Haz antes una copia de seguridad del servicio.
- El heartbeat se retira: el heartbeat diario de la instantánea del servidor pasa a ser una automatización normal, visible en Automatizaciones.
- Tasks y TaskFlow se han eliminado; usa subagentes, automatizaciones o procesos en segundo plano.
- Los chats de grupo ahora responden a cada solicitud aceptada; establece \`agents.defaults.silentReply.group\` en \`"allow"\` para conservar las respuestas opcionales.

**Paquete de StartOS**

- Nueva acción **Configurar Signal**: chatea con tu agente por Signal a través del servicio Signal Messenger Bridge (0.101:2 o posterior).
- Corrige el canal SimpleX, que fallaba con un error de autenticación en StartOS 0.4.1. Actualiza primero SimpleX Websocket Bridge a 7.0.2:3; el complemento de SimpleX se actualiza a 2.2.0 automáticamente.
- Las SecretRefs de \`openclaw.json\` (contraseña del gateway, claves de API de los proveedores, token del bot de Telegram) ya no se eliminan al reiniciar.
- Conectar Telegram conserva el token guardado si dejas el campo en blanco; Configurar proveedor de IA conserva las claves y las filas de modelos que añadiste a un backend local.
- El gateway ya no se ejecuta con \`--verbose\`, así que sus registros están en el nivel info normal.
- Corrige las actualizaciones que se detenían cuando un paquete de complemento configurado, como Codex, necesitaba la reparación de actualización de OpenClaw antes de que doctor pudiera terminar.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.9.4 auf 2026.11.10 und fügt einen Signal-Kanal hinzu.

**Highlights**

- Lenken Sie eine laufende Unterhaltung, ohne sie zu stoppen, bearbeiten Sie Nachrichten in der Warteschlange und übernehmen Sie den Browser des Agenten in der Web-Oberfläche.
- Unterhaltungen teilen, archivieren, zurückstellen und durchsuchen; Entwürfe und unfertige Antworten überstehen Neuladen und Gateway-Neustarts.
- Ihr Agent kann installierte Skills durchsuchen, Agenten lassen sich aus ClawHub-Vorlagen hinzufügen, und Ergebnisse von Subagenten kommen auch nach einem Gateway-Neustart an.
- Neue Modelle, darunter Claude Opus 5.5 und Haiku 5.5, GPT-6 Sol und Luna sowie Grok 4.7.
- Geringerer Speicherbedarf beim Start und sicherere Updates mit geprüften Sicherungen und Wiederherstellung.

**Vor dem Update**

- **Dieses Update migriert die Zustandsdatenbank von OpenClaw und kann nicht rückgängig gemacht werden.** Sichern Sie zuerst den Dienst.
- Heartbeat entfällt: Der tägliche Heartbeat für den Server-Snapshot wird zu einer normalen Automatisierung, die unter Automatisierungen aufgeführt ist.
- Tasks und TaskFlow wurden entfernt; verwenden Sie stattdessen Subagenten, Automatisierungen oder Hintergrundprozesse.
- Gruppenchats beantworten jetzt jede angenommene Anfrage; setzen Sie \`agents.defaults.silentReply.group\` auf \`"allow"\`, um optionale Antworten beizubehalten.

**StartOS-Paket**

- Neue Aktion **Signal konfigurieren**: Chatten Sie mit Ihrem Agenten über Signal mithilfe des Dienstes Signal Messenger Bridge (0.101:2 oder neuer).
- Behebt den SimpleX-Kanal, der unter StartOS 0.4.1 mit einem Authentifizierungsfehler fehlschlug. Aktualisieren Sie zuerst SimpleX Websocket Bridge auf 7.0.2:3; das SimpleX-Plugin wird automatisch auf 2.2.0 aktualisiert.
- SecretRefs in \`openclaw.json\` (Gateway-Passwort, API-Schlüssel der Anbieter, Telegram-Bot-Token) werden beim Neustart nicht mehr entfernt.
- Telegram verbinden behält das gespeicherte Bot-Token, wenn das Feld leer bleibt; KI-Anbieter konfigurieren behält Schlüssel und Modellzeilen, die Sie einem lokalen Backend hinzugefügt haben.
- Das Gateway läuft nicht mehr mit \`--verbose\`, seine Logs liegen also auf der normalen Info-Stufe.
- Behebt Updates, die stoppten, wenn ein konfiguriertes Plugin-Paket wie Codex vor Abschluss des Doctors die Update-Reparatur von OpenClaw benötigte.

[Vollständige Release-Notes](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.9.4 do 2026.11.10 i dodaje kanał Signal.

**Najważniejsze zmiany**

- Kieruj trwającą rozmową bez jej zatrzymywania, edytuj wiadomości w kolejce i przejmuj przeglądarkę agenta w interfejsie WWW.
- Udostępniaj, archiwizuj, odkładaj i przeszukuj rozmowy; wersje robocze i niedokończone odpowiedzi przetrwają odświeżenie i restart bramy.
- Agent może przeszukiwać zainstalowane umiejętności, agentów można dodawać z szablonów ClawHub, a wyniki subagentów docierają mimo restartu bramy.
- Nowe modele, w tym Claude Opus 5.5 i Haiku 5.5, GPT-6 Sol i Luna oraz Grok 4.7.
- Mniejsze zużycie pamięci przy starcie oraz bezpieczniejsze aktualizacje ze zweryfikowanymi kopiami zapasowymi i odzyskiwaniem.

**Przed aktualizacją**

- **Ta aktualizacja migruje bazę danych stanu OpenClaw i nie można jej cofnąć.** Najpierw wykonaj kopię zapasową usługi.
- Heartbeat został wycofany: codzienny heartbeat migawki serwera staje się zwykłą automatyzacją, widoczną w Automatyzacjach.
- Tasks i TaskFlow zostały usunięte; używaj subagentów, automatyzacji lub procesów w tle.
- Czaty grupowe odpowiadają teraz na każde zaakceptowane żądanie; ustaw \`agents.defaults.silentReply.group\` na \`"allow"\`, aby zachować opcjonalne odpowiedzi.

**Pakiet StartOS**

- Nowa akcja **Konfiguruj Signal**: rozmawiaj z agentem przez Signal za pośrednictwem usługi Signal Messenger Bridge (0.101:2 lub nowszej).
- Naprawia kanał SimpleX, który w StartOS 0.4.1 kończył się błędem uwierzytelniania. Najpierw zaktualizuj SimpleX Websocket Bridge do 7.0.2:3; wtyczka SimpleX zostanie automatycznie zaktualizowana do 2.2.0.
- Odwołania SecretRef w \`openclaw.json\` (hasło bramy, klucze API dostawców, token bota Telegram) nie są już usuwane przy restarcie.
- Połącz Telegram zachowuje zapisany token bota, gdy pole zostanie puste; Konfiguruj dostawcę AI zachowuje klucze i wiersze modeli dodane do lokalnego backendu.
- Brama nie działa już z opcją \`--verbose\`, więc jej logi są na zwykłym poziomie info.
- Naprawia aktualizacje, które zatrzymywały się, gdy skonfigurowany pakiet wtyczki, taki jak Codex, wymagał naprawy aktualizacji OpenClaw przed zakończeniem działania doctor.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.9.4 vers 2026.11.10 et ajoute un canal Signal.

**Points forts**

- Orientez une conversation en cours sans l'arrêter, modifiez les messages en file d'attente et prenez la main sur le navigateur de l'agent depuis l'interface web.
- Partagez, archivez, mettez en veille et recherchez vos conversations ; les brouillons et les réponses inachevées survivent aux rechargements et aux redémarrages de la passerelle.
- Votre agent peut rechercher parmi les skills installées, vous pouvez ajouter des agents à partir de modèles ClawHub, et les résultats des sous-agents arrivent malgré un redémarrage de la passerelle.
- Nouveaux modèles, dont Claude Opus 5.5 et Haiku 5.5, GPT-6 Sol et Luna, et Grok 4.7.
- Moins de mémoire utilisée au démarrage et des mises à jour plus sûres avec sauvegardes vérifiées et récupération.

**Avant la mise à jour**

- **Cette mise à jour migre la base de données d'état d'OpenClaw et ne peut pas être annulée.** Sauvegardez d'abord le service.
- Le heartbeat est retiré : le heartbeat quotidien de l'instantané du serveur devient une automatisation ordinaire, visible dans Automatisations.
- Tasks et TaskFlow sont supprimés ; utilisez des sous-agents, des automatisations ou des processus en arrière-plan.
- Les discussions de groupe répondent désormais à chaque demande acceptée ; réglez \`agents.defaults.silentReply.group\` sur \`"allow"\` pour conserver les réponses facultatives.

**Paquet StartOS**

- Nouvelle action **Configurer Signal** : discutez avec votre agent sur Signal via le service Signal Messenger Bridge (0.101:2 ou ultérieur).
- Corrige le canal SimpleX, qui échouait avec une erreur d'authentification sous StartOS 0.4.1. Mettez d'abord SimpleX Websocket Bridge à jour vers 7.0.2:3 ; le plugin SimpleX est mis à jour vers 2.2.0 automatiquement.
- Les SecretRefs de \`openclaw.json\` (mot de passe de la passerelle, clés d'API des fournisseurs, jeton du bot Telegram) ne sont plus supprimées au redémarrage.
- Connecter Telegram conserve le jeton enregistré si le champ est laissé vide ; Configurer le fournisseur d'IA conserve les clés et les lignes de modèles ajoutées à un backend local.
- La passerelle ne s'exécute plus avec \`--verbose\` : ses journaux sont au niveau info normal.
- Corrige les mises à jour qui s'arrêtaient lorsqu'un paquet de plugin configuré, tel que Codex, nécessitait la réparation de mise à jour d'OpenClaw avant que doctor puisse terminer.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      await moveSimplexToProxy(effects)
      // Read before doctor converts it.
      const hadSnapshotHeartbeat = await heartbeatHasPrompt()

      // Releases since 2026.9.4 migrate the state database and retire config the
      // gateway refuses to start on (heartbeat, Tasks). Upstream's updater runs
      // doctor before serving; this image's entrypoint is the bare gateway.
      const args = ['doctor', '--fix', '--non-interactive']
      const runDoctor = async () => {
        const r = await runOpenclawCliStopped(
          effects,
          'openclaw-doctor',
          args,
          DOCTOR_TIMEOUT_MS,
        )
        // Doctor took that heartbeat out of the config: it is the snapshot
        // automation now, even if this run goes on to fail.
        if (hadSnapshotHeartbeat && !(await heartbeatHasPrompt()))
          await markSnapshotAutomation()
        return {
          code: r.exitCode ?? r.exitSignal,
          output: `${String(r.stderr)}\n${String(r.stdout)}`,
        }
      }

      let result = await runDoctor()
      let updateRepairAttempts = 0
      const repairPendingPluginConvergence = async () => {
        if (result.code === 0 || !doctorNeedsUpdateRepair(result.output)) return
        updateRepairAttempts += 1

        const repairArgs = [
          'update',
          'repair',
          // --yes skips interactive confirmation only. Capability widening
          // remains refused unless --accept-capabilities is explicitly passed.
          '--yes',
          '--no-restart',
          '--json',
        ]
        let repairOutput = ''
        let repairFailure: string | null = null
        try {
          const repair = await runOpenclawCliStopped(
            effects,
            `openclaw-update-repair-${updateRepairAttempts}`,
            repairArgs,
            DOCTOR_TIMEOUT_MS,
            { OPENCLAW_SERVICE_REPAIR_POLICY: 'external' },
          )
          repairOutput = `${String(repair.stderr)}\n${String(repair.stdout)}`
          if (repair.exitCode !== 0 || repair.exitSignal) {
            repairFailure = `update repair exited ${repair.exitCode ?? repair.exitSignal}`
          } else {
            repairFailure = updateRepairJsonFailure(String(repair.stdout))
          }
        } catch (err) {
          repairFailure = `update repair failed: ${String(err)}`
        }

        // Doctor is an additional state-health gate even when update repair
        // throws or times out. It cannot override an incomplete repair.
        let doctorFailure: string | null = null
        let doctorOutput = ''
        try {
          result = await runDoctor()
          doctorOutput = result.output
        } catch (err) {
          doctorFailure = `doctor rerun failed: ${String(err)}`
          doctorOutput = doctorFailure
        }
        result.output = `openclaw ${repairArgs.join(' ')}:\n${repairOutput}\n\n${doctorOutput}`
        if (repairFailure || doctorFailure) {
          throw new Error(
            `${i18n('OpenClaw could not migrate its state')} (${[repairFailure, doctorFailure].filter(Boolean).join('; ')}):\n${result.output}`,
          )
        }
      }
      await repairPendingPluginConvergence()

      // Doctor exits 1 for a plugin that cannot load, after its repairs ran.
      // Upgrade ours to their pins, then check again; installs come after
      // doctor so they never run against unmigrated state.
      if (result.code !== 0) {
        let upgradedManagedPlugin = false
        for (const id of doctorPluginLoadFailures(result.output)) {
          if (await pluginUpgrades[id]?.(effects)) upgradedManagedPlugin = true
        }
        if (upgradedManagedPlugin) {
          result = await runDoctor()
          // A package-managed plugin upgrade can expose a pending convergence
          // diagnostic that was not present in the first doctor output.
          await repairPendingPluginConvergence()
        }
      }
      if (result.code === 0) return

      const failedPlugins = doctorPluginLoadFailures(result.output)
      if (failedPlugins.length) {
        throw new Error(
          `${i18n('OpenClaw migrated its state, but these plugins cannot load on this version')}: ${failedPlugins.join(', ')}. ${i18n('Update or disable them (for SimpleX, set Configure SimpleX to Disabled), then update again.')}\n${result.output}`,
        )
      }
      throw new Error(
        `${i18n('OpenClaw could not migrate its state')} (openclaw ${args.join(' ')}, exit ${result.code}):\n${result.output}`,
      )
    },
    down: IMPOSSIBLE,
  },
})
