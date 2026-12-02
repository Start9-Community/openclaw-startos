import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { upgradeSignalPluginForUpdate } from '../actions/configureSignal'
import { migrateWithDoctor } from '../doctorMigration'

export const current = VersionInfo.of({
  version: '2026.12.1:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.11.10 to 2026.12.1.

**Highlights**

- Faster multi-step tasks: your agent runs several actions together instead of pausing after each one, with your approvals and permissions unchanged.
- Chats stay fast as you connect more plugins: your agent looks up only the tools a task needs.
- Start a new agent from a ready-made Template, or share one of your own, under **Customize > Templates**.
- Signal: \`/approve\` and approval reactions work for UUID approvers, and view-once photos and videos are no longer passed to your agent.

**Before you update**

- **This update migrates OpenClaw's state database and cannot be rolled back.** Back up the service first.
- In the Web UI, Plugins is now **Customize** and Users is now **People**.

**StartOS package**

- The Signal plugin is updated to 2026.12.1 for you.
- The container runs Node.js 26.14.0.

[Full upstream release notes](https://docs.openclaw.ai/releases/2026.12.1)`,
    es_ES: `Actualiza OpenClaw de 2026.11.10 a 2026.12.1.

**Novedades**

- Tareas de varios pasos más rápidas: tu agente ejecuta varias acciones juntas en lugar de detenerse tras cada una, sin cambiar tus aprobaciones ni permisos.
- Los chats siguen siendo rápidos aunque conectes más complementos: tu agente consulta solo las herramientas que necesita cada tarea.
- Crea un agente a partir de una plantilla lista para usar, o comparte una propia, en **Customize > Templates**.
- Signal: \`/approve\` y las reacciones de aprobación funcionan con aprobadores identificados por UUID, y las fotos y vídeos de visualización única ya no se pasan a tu agente.

**Antes de actualizar**

- **Esta actualización migra la base de datos de estado de OpenClaw y no se puede revertir.** Haz primero una copia de seguridad del servicio.
- En la interfaz web, Plugins pasa a llamarse **Customize** y Users pasa a llamarse **People**.

**Paquete de StartOS**

- El complemento de Signal se actualiza a 2026.12.1 automáticamente.
- El contenedor ejecuta Node.js 26.14.0.

[Notas de la versión completas](https://docs.openclaw.ai/releases/2026.12.1)`,
    de_DE: `Aktualisiert OpenClaw von 2026.11.10 auf 2026.12.1.

**Highlights**

- Schnellere mehrstufige Aufgaben: Dein Agent führt mehrere Aktionen gemeinsam aus, statt nach jeder einzelnen anzuhalten; deine Freigaben und Berechtigungen bleiben unverändert.
- Chats bleiben schnell, auch wenn du mehr Plugins verbindest: Dein Agent ruft nur die Werkzeuge ab, die eine Aufgabe braucht.
- Starte einen neuen Agenten aus einer fertigen Vorlage oder teile eine eigene, unter **Customize > Templates**.
- Signal: \`/approve\` und Freigabe-Reaktionen funktionieren für Freigebende mit UUID, und Fotos und Videos zur einmaligen Ansicht werden nicht mehr an deinen Agenten weitergegeben.

**Vor dem Update**

- **Dieses Update migriert die Zustandsdatenbank von OpenClaw und kann nicht rückgängig gemacht werden.** Sichere den Dienst zuerst.
- In der Weboberfläche heißt Plugins jetzt **Customize** und Users jetzt **People**.

**StartOS-Paket**

- Das Signal-Plugin wird automatisch auf 2026.12.1 aktualisiert.
- Der Container läuft mit Node.js 26.14.0.

[Vollständige Versionshinweise](https://docs.openclaw.ai/releases/2026.12.1)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.11.10 do 2026.12.1.

**Najważniejsze zmiany**

- Szybsze zadania wieloetapowe: agent wykonuje kilka działań naraz zamiast zatrzymywać się po każdym z nich, a Twoje zgody i uprawnienia pozostają bez zmian.
- Czaty pozostają szybkie nawet po podłączeniu kolejnych wtyczek: agent sięga tylko po narzędzia potrzebne do danego zadania.
- Utwórz nowego agenta z gotowego szablonu lub udostępnij własny w **Customize > Templates**.
- Signal: \`/approve\` i reakcje zatwierdzające działają dla zatwierdzających identyfikowanych przez UUID, a zdjęcia i filmy jednorazowego wyświetlenia nie są już przekazywane agentowi.

**Przed aktualizacją**

- **Ta aktualizacja migruje bazę danych stanu OpenClaw i nie można jej cofnąć.** Najpierw wykonaj kopię zapasową usługi.
- W interfejsie webowym Plugins nazywa się teraz **Customize**, a Users — **People**.

**Pakiet StartOS**

- Wtyczka Signal zostaje automatycznie zaktualizowana do 2026.12.1.
- Kontener działa na Node.js 26.14.0.

[Pełne informacje o wydaniu](https://docs.openclaw.ai/releases/2026.12.1)`,
    fr_FR: `Met à jour OpenClaw de 2026.11.10 vers 2026.12.1.

**Points forts**

- Tâches en plusieurs étapes plus rapides : votre agent exécute plusieurs actions ensemble au lieu de s'arrêter après chacune, sans changer vos approbations ni vos permissions.
- Les discussions restent rapides même avec davantage de plugins connectés : votre agent ne consulte que les outils nécessaires à la tâche.
- Créez un agent à partir d'un modèle prêt à l'emploi, ou partagez le vôtre, sous **Customize > Templates**.
- Signal : \`/approve\` et les réactions d'approbation fonctionnent pour les approbateurs identifiés par UUID, et les photos et vidéos à affichage unique ne sont plus transmises à votre agent.

**Avant de mettre à jour**

- **Cette mise à jour migre la base de données d'état d'OpenClaw et ne peut pas être annulée.** Sauvegardez d'abord le service.
- Dans l'interface web, Plugins s'appelle désormais **Customize** et Users **People**.

**Paquet StartOS**

- Le plugin Signal est mis à jour vers 2026.12.1 automatiquement.
- Le conteneur utilise Node.js 26.14.0.

[Notes de version complètes](https://docs.openclaw.ai/releases/2026.12.1)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // 2026.12.1 migrates the state databases (schema changes). The gateway
      // would also do it on its first start; doctor does it first, as
      // upstream's updater does, so a failure rolls the update back.
      await migrateWithDoctor(effects)

      // Doctor moves official plugins to the new release itself, but only on a
      // best-effort basis. The 2026.11.10 Signal plugin still loads, so a
      // failed install here is left to the startup check's task.
      try {
        await upgradeSignalPluginForUpdate(effects)
      } catch (err) {
        console.warn(
          `Could not upgrade the Signal plugin: ${(err as Error).message}`,
        )
      }
    },
    down: IMPOSSIBLE,
  },
})
