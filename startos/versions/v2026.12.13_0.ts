import { VersionInfo } from '@start9labs/start-sdk'
import { SIGNAL_PLUGIN } from '../actions/configureSignal'
import { migrateWithDoctor } from '../doctorMigration'
import { openclawJson } from '../fileModels/openclaw.json'
import { removeAgentGuidance } from '../guidance'
import { pinPluginForDowngrade } from '../plugins'
import { removeServerState } from '../serverState'
import { restoreLegacySnapshotAutomation } from '../snapshotAutomation'
import { retirePackageWorkspaceContent } from '../workspaceRetirement'

const PREVIOUS = '2026.12.10'

export const v_2026_12_13_0 = VersionInfo.of({
  version: '2026.12.13:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.12.10 to 2026.12.13.

- Share folders with your agent: give OpenClaw access to a volume under System → Shared Volumes and the agent finds it in /mnt/volumes.
- Maple is now a choice in Configure AI Provider, through the Maple Proxy service.
- For Ollama, vLLM and llama.cpp, Configure AI Provider can set a model's context window, reasoning and image input, and a custom API key.
- Manage automations from the Web UI sidebar.
- Archive sessions in bulk and filter them by group or person in the Sessions hub.
- Chats in progress survive a gateway restart, and interrupted replies are recovered.
- Idle chats compact by themselves, after saving what matters to memory.
- Stricter access checks for tools, device pairing and automations.
- Your agent's SOUL.md, IDENTITY.md and MEMORY.md are now yours alone: updates no longer overwrite them, and the server snapshot moved out of MEMORY.md into a file of its own.
- The server snapshot and its daily automation now exist only while Login to StartOS is in effect, and the daily refresh no longer uses your AI model.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.12.10 a 2026.12.13.

- Comparte carpetas con tu agente: da acceso a OpenClaw a un volumen en Sistema → Volúmenes compartidos y el agente lo encuentra en /mnt/volumes.
- Maple es ahora una opción en Configurar proveedor de IA, mediante el servicio Maple Proxy.
- Para Ollama, vLLM y llama.cpp, Configurar proveedor de IA puede definir la ventana de contexto, el razonamiento y la entrada de imágenes de un modelo, y una clave de API personalizada.
- Gestiona las automatizaciones desde la barra lateral de la interfaz web.
- Archiva sesiones en bloque y fíltralas por grupo o persona en el centro de sesiones.
- Los chats en curso sobreviven a un reinicio del gateway, y las respuestas interrumpidas se recuperan.
- Los chats inactivos se compactan solos, tras guardar lo importante en la memoria.
- Comprobaciones de acceso más estrictas para herramientas, emparejamiento de dispositivos y automatizaciones.
- Los archivos SOUL.md, IDENTITY.md y MEMORY.md de tu agente ahora son solo tuyos: las actualizaciones ya no los sobrescriben, y la instantánea del servidor ha pasado de MEMORY.md a un archivo propio.
- La instantánea del servidor y su automatización diaria ahora solo existen mientras esté vigente Iniciar sesión en StartOS, y la actualización diaria ya no usa tu modelo de IA.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.12.10 auf 2026.12.13.

- Ordner mit deinem Agenten teilen: Gib OpenClaw unter System → Freigegebene Volumes Zugriff auf ein Volume, und der Agent findet es unter /mnt/volumes.
- Maple steht jetzt in „KI-Anbieter konfigurieren“ zur Auswahl, über den Dienst Maple Proxy.
- Für Ollama, vLLM und llama.cpp kann „KI-Anbieter konfigurieren“ das Kontextfenster, Reasoning und die Bildeingabe eines Modells sowie einen benutzerdefinierten API-Schlüssel festlegen.
- Verwalte Automatisierungen über die Seitenleiste der Weboberfläche.
- Archiviere mehrere Sitzungen auf einmal und filtere sie im Sitzungs-Hub nach Gruppe oder Person.
- Laufende Chats überstehen einen Neustart des Gateways, und unterbrochene Antworten werden wiederhergestellt.
- Inaktive Chats werden von selbst komprimiert, nachdem das Wichtige im Gedächtnis gespeichert wurde.
- Strengere Zugriffsprüfungen für Tools, Gerätekopplung und Automatisierungen.
- SOUL.md, IDENTITY.md und MEMORY.md deines Agenten gehören jetzt allein dir: Updates überschreiben sie nicht mehr, und der Server-Snapshot ist aus MEMORY.md in eine eigene Datei umgezogen.
- Den Server-Snapshot und seine tägliche Automatisierung gibt es nur noch, solange „Bei StartOS anmelden“ in Kraft ist, und die tägliche Aktualisierung nutzt dein KI-Modell nicht mehr.

[Vollständige Versionshinweise](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.12.10 do 2026.12.13.

- Udostępniaj foldery agentowi: przyznaj OpenClaw dostęp do woluminu w System → Woluminy współdzielone, a agent znajdzie go w /mnt/volumes.
- Maple jest teraz dostępny w akcji Konfiguruj dostawcę AI, przez usługę Maple Proxy.
- Dla Ollama, vLLM i llama.cpp akcja Konfiguruj dostawcę AI pozwala ustawić okno kontekstu, rozumowanie i obsługę obrazów modelu oraz własny klucz API.
- Zarządzaj automatyzacjami z paska bocznego interfejsu webowego.
- Archiwizuj wiele sesji naraz i filtruj je według grupy lub osoby w centrum sesji.
- Trwające czaty przetrwają restart bramy, a przerwane odpowiedzi są odzyskiwane.
- Nieaktywne czaty kompaktują się same, po zapisaniu najważniejszych rzeczy w pamięci.
- Bardziej rygorystyczne kontrole dostępu dla narzędzi, parowania urządzeń i automatyzacji.
- Pliki SOUL.md, IDENTITY.md i MEMORY.md agenta należą teraz tylko do Ciebie: aktualizacje już ich nie nadpisują, a migawka serwera została przeniesiona z MEMORY.md do osobnego pliku.
- Migawka serwera i jej codzienna automatyzacja istnieją teraz tylko wtedy, gdy obowiązuje Zaloguj się do StartOS, a codzienne odświeżanie nie korzysta już z Twojego modelu AI.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.12.10 vers 2026.12.13.

- Partagez des dossiers avec votre agent : donnez à OpenClaw l'accès à un volume dans Système → Volumes partagés et l'agent le trouve dans /mnt/volumes.
- Maple est désormais proposé dans Configurer le fournisseur d'IA, via le service Maple Proxy.
- Pour Ollama, vLLM et llama.cpp, Configurer le fournisseur d'IA permet de définir la fenêtre de contexte, le raisonnement et l'entrée d'images d'un modèle, ainsi qu'une clé d'API personnalisée.
- Gérez les automatisations depuis la barre latérale de l'interface web.
- Archivez plusieurs sessions à la fois et filtrez-les par groupe ou par personne dans le hub des sessions.
- Les discussions en cours survivent à un redémarrage de la passerelle, et les réponses interrompues sont récupérées.
- Les discussions inactives se compactent d'elles-mêmes, après avoir enregistré l'essentiel en mémoire.
- Contrôles d'accès plus stricts pour les outils, l'appairage des appareils et les automatisations.
- Les fichiers SOUL.md, IDENTITY.md et MEMORY.md de votre agent n'appartiennent plus qu'à vous : les mises à jour ne les écrasent plus, et l'instantané du serveur a quitté MEMORY.md pour un fichier à part.
- L'instantané du serveur et son automatisation quotidienne n'existent désormais que tant que Se connecter à StartOS est en vigueur, et l'actualisation quotidienne n'utilise plus votre modèle d'IA.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // Coming from 2026.12.10 there is no state to convert: the databases
      // stay at the same schema. What moves is the Signal plugin, which is
      // released with OpenClaw and pinned to it. Doctor brings it to the new
      // release, and the helper installs the pin when doctor did not.
      await migrateWithDoctor(effects)
      // This release stops writing into the agent's workspace; hand back
      // what earlier ones put there.
      await retirePackageWorkspaceContent()
    },
    // 2026.12.10 reads these databases as they are. Two things it does not
    // accept are put back: the Signal plugin, whose 2026.12.13 build requires
    // that OpenClaw, and the config's stamp of the release that last wrote
    // it, which the install below and ordinary use both set, and on which an
    // older gateway refuses to start.
    down: async ({ effects }) => {
      await pinPluginForDowngrade(effects, SIGNAL_PLUGIN, PREVIOUS)
      await openclawJson.merge(effects, {
        meta: { lastTouchedVersion: PREVIOUS },
      })
      await removeAgentGuidance(effects)
      // Best effort, like the plugin pin: a prompt left pointing at the
      // snapshot file changes nothing once that file is gone.
      await restoreLegacySnapshotAutomation(effects).catch((e) =>
        console.warn(`Could not restore the snapshot automation: ${String(e)}`),
      )
      await removeServerState()
    },
  },
})
