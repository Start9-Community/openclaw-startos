import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { migrateWithDoctor } from '../doctorMigration'

export const current = VersionInfo.of({
  version: '2026.12.10:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.12.4 to 2026.12.10.

**This update migrates OpenClaw's state database and cannot be rolled back.** Back up the service first. It requires StartOS 0.4.3 or later.

- Open a local web tool or dashboard as a full OpenClaw page, with a stable link in the sidebar.
- Finishing a plugin install or sign-in from a chat recommendation card continues your original request.
- Send a new direction while the agent waits on a long command, without stopping the command.
- Long chats open at the latest messages and load older ones as you scroll.
- The Signal plugin is updated for you, and the container runs Node.js 26.15.0, a security release.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.12.4 a 2026.12.10.

**Esta actualización migra la base de datos de estado de OpenClaw y no se puede revertir.** Haz primero una copia de seguridad del servicio. Requiere StartOS 0.4.3 o posterior.

- Abre una herramienta web local o un panel como una página completa de OpenClaw, con un enlace fijo en la barra lateral.
- Terminar la instalación de un complemento o un inicio de sesión desde una tarjeta de recomendación del chat continúa tu solicitud original.
- Envía una nueva indicación mientras el agente espera a un comando largo, sin detener el comando.
- Los chats largos se abren en los mensajes más recientes y cargan los anteriores al desplazarte.
- El complemento de Signal se actualiza automáticamente, y el contenedor ejecuta Node.js 26.15.0, una versión de seguridad.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.12.4 auf 2026.12.10.

**Dieses Update migriert die Zustandsdatenbank von OpenClaw und kann nicht rückgängig gemacht werden.** Sichere den Dienst zuerst. Es erfordert StartOS 0.4.3 oder neuer.

- Öffne ein lokales Web-Tool oder Dashboard als vollständige OpenClaw-Seite, mit einem festen Link in der Seitenleiste.
- Wenn du eine Plugin-Installation oder Anmeldung über eine Empfehlungskarte im Chat abschließt, wird deine ursprüngliche Anfrage fortgesetzt.
- Gib eine neue Richtung vor, während der Agent auf einen langen Befehl wartet, ohne den Befehl zu stoppen.
- Lange Chats öffnen bei den neuesten Nachrichten und laden ältere beim Scrollen nach.
- Das Signal-Plugin wird automatisch aktualisiert, und der Container läuft mit Node.js 26.15.0, einem Sicherheitsrelease.

[Vollständige Versionshinweise](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.12.4 do 2026.12.10.

**Ta aktualizacja migruje bazę danych stanu OpenClaw i nie można jej cofnąć.** Najpierw wykonaj kopię zapasową usługi. Wymaga StartOS 0.4.3 lub nowszego.

- Otwórz lokalne narzędzie webowe lub panel jako pełną stronę OpenClaw, ze stałym linkiem na pasku bocznym.
- Dokończenie instalacji wtyczki lub logowania z karty rekomendacji w czacie wznawia Twoją pierwotną prośbę.
- Wyślij nowe polecenie, gdy agent czeka na długie polecenie, bez zatrzymywania go.
- Długie czaty otwierają się na najnowszych wiadomościach i wczytują starsze podczas przewijania.
- Wtyczka Signal aktualizuje się automatycznie, a kontener działa na Node.js 26.15.0, wydaniu z poprawkami bezpieczeństwa.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.12.4 vers 2026.12.10.

**Cette mise à jour migre la base de données d'état d'OpenClaw et ne peut pas être annulée.** Sauvegardez d'abord le service. Elle nécessite StartOS 0.4.3 ou une version ultérieure.

- Ouvrez un outil web local ou un tableau de bord comme une page OpenClaw complète, avec un lien fixe dans la barre latérale.
- Terminer l'installation d'un plugin ou une connexion depuis une carte de recommandation du chat poursuit votre demande initiale.
- Donnez une nouvelle consigne pendant que l'agent attend une longue commande, sans arrêter la commande.
- Les longues discussions s'ouvrent sur les derniers messages et chargent les plus anciens au défilement.
- Le plugin Signal est mis à jour automatiquement, et le conteneur utilise Node.js 26.15.0, une version de sécurité.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // 2026.12.10 migrates the state databases, and doctor moves the Signal
      // plugin, which is released with OpenClaw and pinned to it; the helper
      // installs the pin when doctor did not.
      await migrateWithDoctor(effects)
    },
    // 2026.12.4 refuses a state database 2026.12.10 has migrated.
    down: IMPOSSIBLE,
  },
})
