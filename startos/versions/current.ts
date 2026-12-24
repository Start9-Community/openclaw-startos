import { VersionInfo } from '@start9labs/start-sdk'
import { SIGNAL_PLUGIN } from '../actions/configureSignal'
import { migrateWithDoctor } from '../doctorMigration'
import { openclawJson } from '../fileModels/openclaw.json'
import { pinPluginForDowngrade } from '../plugins'

const PREVIOUS = '2026.12.17'

export const current = VersionInfo.of({
  version: '2026.12.22:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.12.17 to 2026.12.22.

- Claude Opus 5.6 and Sonnet 5.6 are available. OpenClaw's built-in Opus and Sonnet shortcuts now select 5.6; a specific version you chose stays as it is.
- Side questions with /btw and /side are rebuilt: OpenClaw can use your saved conversation, read files and look things up while it keeps working on your original task. The question and answer stay out of the main chat history.
- OpenClaw reviews recurring automations that run a prompt once they have run five times, and suggests improvements under "Inbox → System". Reviews use your agent's default model and can cost money. Nothing changes unless you agree.
- Dreaming is retired, and its schedule and settings are removed by this update. To keep excerpts from past sessions, use "Import memory → From past sessions". When you switch memory to Knowledge, you can copy your existing memories across.
- In the Web UI, messages no longer get stuck on "Applying session settings" after you change the model, thinking level or speed.
- Queued messages stay in order when delivery is retried after a disconnect, and are no longer lost after a gateway crash.
- Long chats keep their first message when they are summarized, and can continue after a summary fails.
- After a gateway restart, recurring automations no longer skip runs that came due while it was starting, and running subagents pick up where they left off and deliver their results.
- On Signal, a message you cancelled no longer holds up later messages. Signal and WhatsApp retry direct messages when pairing approvals are briefly unavailable, instead of dropping them or asking people to pair again.
- When Telegram rejects an attachment, OpenClaw still sends the other files and retries the rejected one once.
- Automations can ask the chat that created them to repair a broken check while their other results keep arriving.
- On desktop, drag a chat onto another chat of the same agent to nest it in the sidebar.
- Admins can save an SSH connection so agents can run commands on another computer. By default every agent with SSH command access can use a newly saved machine, so check access before saving one.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.12.17 a 2026.12.22.

- Claude Opus 5.6 y Sonnet 5.6 están disponibles. Los accesos directos Opus y Sonnet de OpenClaw seleccionan ahora la versión 5.6; si elegiste una versión concreta, se mantiene.
- Las preguntas paralelas con /btw y /side se han rehecho: OpenClaw puede usar tu conversación guardada, leer archivos y buscar información mientras sigue con tu tarea original. La pregunta y la respuesta no se añaden al historial del chat principal.
- OpenClaw revisa las automatizaciones periódicas que ejecutan una instrucción cuando llevan cinco ejecuciones y propone mejoras en «Inbox → System». Las revisiones usan el modelo predeterminado de tu agente y pueden tener coste. Nada cambia si no lo aceptas.
- Dreaming se retira, y esta actualización elimina su programación y sus ajustes. Para conservar extractos de sesiones anteriores, usa «Import memory → From past sessions». Al cambiar la memoria a Knowledge puedes copiar tus recuerdos existentes.
- En la interfaz web, los mensajes ya no se quedan en «Applying session settings» tras cambiar el modelo, el nivel de razonamiento o la velocidad.
- Los mensajes en cola conservan su orden cuando se reintenta la entrega tras una desconexión, y ya no se pierden tras un fallo del gateway.
- Los chats largos conservan su primer mensaje al resumirse y pueden continuar aunque falle un resumen.
- Tras reiniciar el gateway, las automatizaciones periódicas ya no omiten las ejecuciones que vencían durante el arranque, y los subagentes en curso se reanudan y entregan sus resultados.
- En Signal, un mensaje que cancelaste ya no retrasa los mensajes posteriores. Signal y WhatsApp reintentan los mensajes directos cuando las aprobaciones de emparejamiento no están disponibles temporalmente, en lugar de descartarlos o pedir que se vuelva a emparejar.
- Cuando Telegram rechaza un adjunto, OpenClaw sigue enviando los demás archivos y reintenta una vez el rechazado.
- Las automatizaciones pueden pedir al chat que las creó que repare una comprobación que falla, mientras siguen llegando sus demás resultados.
- En el escritorio, arrastra un chat sobre otro del mismo agente para anidarlo en la barra lateral.
- Los administradores pueden guardar una conexión SSH para que los agentes ejecuten comandos en otro equipo. De forma predeterminada, todos los agentes con acceso a comandos SSH pueden usar un equipo recién guardado, así que revisa el acceso antes de guardarlo.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.12.17 auf 2026.12.22.

- Claude Opus 5.6 und Sonnet 5.6 sind verfügbar. Die eingebauten Kurzbefehle Opus und Sonnet wählen jetzt 5.6; eine von dir gewählte bestimmte Version bleibt erhalten.
- Nebenfragen mit /btw und /side wurden neu gebaut: OpenClaw kann deine gespeicherte Unterhaltung nutzen, Dateien lesen und nachschlagen, während es an deiner ursprünglichen Aufgabe weiterarbeitet. Frage und Antwort landen nicht im Verlauf des Hauptchats.
- OpenClaw prüft wiederkehrende Automatisierungen, die einen Prompt ausführen, nach fünf Läufen und schlägt unter „Inbox → System“ Verbesserungen vor. Die Prüfungen nutzen das Standardmodell deines Agenten und können Kosten verursachen. Ohne deine Zustimmung ändert sich nichts.
- Dreaming wird eingestellt; dieses Update entfernt seinen Zeitplan und seine Einstellungen. Um Auszüge aus früheren Sitzungen zu behalten, nutze „Import memory → From past sessions“. Beim Wechsel des Gedächtnisses zu Knowledge kannst du deine vorhandenen Erinnerungen übernehmen.
- In der Weboberfläche bleiben Nachrichten nicht mehr bei „Applying session settings“ hängen, nachdem du Modell, Denkstufe oder Geschwindigkeit geändert hast.
- Wartende Nachrichten bleiben in der richtigen Reihenfolge, wenn die Zustellung nach einem Verbindungsabbruch wiederholt wird, und gehen nach einem Absturz des Gateways nicht mehr verloren.
- Lange Chats behalten beim Zusammenfassen ihre erste Nachricht und können weiterlaufen, wenn eine Zusammenfassung fehlschlägt.
- Nach einem Neustart des Gateways überspringen wiederkehrende Automatisierungen keine Läufe mehr, die während des Starts fällig wurden, und laufende Subagenten machen weiter und liefern ihre Ergebnisse.
- In Signal hält eine von dir abgebrochene Nachricht spätere Nachrichten nicht mehr auf. Signal und WhatsApp versuchen Direktnachrichten erneut, wenn Kopplungsfreigaben vorübergehend nicht verfügbar sind, statt sie zu verwerfen oder eine neue Kopplung zu verlangen.
- Lehnt Telegram einen Anhang ab, sendet OpenClaw die übrigen Dateien trotzdem und versucht die abgelehnte einmal erneut.
- Automatisierungen können den Chat, in dem sie angelegt wurden, bitten, eine fehlgeschlagene Prüfung zu reparieren, während ihre übrigen Ergebnisse weiter eintreffen.
- Am Desktop kannst du einen Chat auf einen anderen Chat desselben Agenten ziehen, um ihn in der Seitenleiste darunter einzuordnen.
- Admins können eine SSH-Verbindung speichern, damit Agenten Befehle auf einem anderen Rechner ausführen. Standardmäßig darf jeder Agent mit SSH-Befehlszugriff einen neu gespeicherten Rechner nutzen; prüfe den Zugriff daher vor dem Speichern.

[Vollständige Versionshinweise](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.12.17 do 2026.12.22.

- Dostępne są Claude Opus 5.6 i Sonnet 5.6. Wbudowane skróty Opus i Sonnet wybierają teraz wersję 5.6; wybrana przez ciebie konkretna wersja pozostaje bez zmian.
- Pytania poboczne /btw i /side zostały przebudowane: OpenClaw może korzystać z zapisanej rozmowy, czytać pliki i wyszukiwać informacje, nie przerywając pierwotnego zadania. Pytanie i odpowiedź nie trafiają do historii głównego czatu.
- OpenClaw przegląda cykliczne automatyzacje wykonujące polecenie dla agenta po pięciu uruchomieniach i proponuje ulepszenia w „Inbox → System”. Przeglądy używają domyślnego modelu agenta i mogą generować koszty. Nic się nie zmienia bez twojej zgody.
- Dreaming zostaje wycofany, a ta aktualizacja usuwa jego harmonogram i ustawienia. Aby zachować fragmenty z wcześniejszych sesji, użyj „Import memory → From past sessions”. Przełączając pamięć na Knowledge, możesz skopiować dotychczasowe wspomnienia.
- W interfejsie webowym wiadomości nie zatrzymują się już na „Applying session settings” po zmianie modelu, poziomu rozumowania lub szybkości.
- Wiadomości w kolejce zachowują kolejność, gdy dostarczanie jest ponawiane po rozłączeniu, i nie giną już po awarii bramy.
- Długie czaty zachowują pierwszą wiadomość podczas streszczania i mogą być kontynuowane, gdy streszczenie się nie powiedzie.
- Po ponownym uruchomieniu bramy cykliczne automatyzacje nie pomijają już uruchomień, których termin przypadł w trakcie startu, a działający subagenci wznawiają pracę i dostarczają wyniki.
- W Signal anulowana przez ciebie wiadomość nie wstrzymuje już kolejnych wiadomości. Signal i WhatsApp ponawiają wiadomości bezpośrednie, gdy zatwierdzenia parowania są chwilowo niedostępne, zamiast je odrzucać lub prosić o ponowne parowanie.
- Gdy Telegram odrzuci załącznik, OpenClaw nadal wysyła pozostałe pliki i raz ponawia wysyłkę odrzuconego.
- Automatyzacje mogą poprosić czat, w którym je utworzono, o naprawę niedziałającego sprawdzenia, podczas gdy pozostałe wyniki nadal docierają.
- Na komputerze przeciągnij czat na inny czat tego samego agenta, aby zagnieździć go w pasku bocznym.
- Administratorzy mogą zapisać połączenie SSH, aby agenci wykonywali polecenia na innym komputerze. Domyślnie każdy agent z dostępem do poleceń SSH może używać nowo zapisanego komputera, więc przed zapisaniem sprawdź dostęp.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.12.17 vers 2026.12.22.

- Claude Opus 5.6 et Sonnet 5.6 sont disponibles. Les raccourcis Opus et Sonnet intégrés à OpenClaw sélectionnent désormais la version 5.6 ; une version précise que vous avez choisie est conservée.
- Les questions annexes avec /btw et /side ont été refaites : OpenClaw peut utiliser votre conversation enregistrée, lire des fichiers et faire des recherches tout en poursuivant votre tâche d'origine. La question et la réponse restent hors de l'historique de la discussion principale.
- OpenClaw examine les automatisations récurrentes qui exécutent une consigne après cinq exécutions et propose des améliorations dans « Inbox → System ». Ces examens utilisent le modèle par défaut de votre agent et peuvent entraîner des frais. Rien ne change sans votre accord.
- Dreaming est retiré, et cette mise à jour supprime sa planification et ses réglages. Pour conserver des extraits de sessions passées, utilisez « Import memory → From past sessions ». En passant la mémoire à Knowledge, vous pouvez copier vos souvenirs existants.
- Dans l'interface web, les messages ne restent plus bloqués sur « Applying session settings » après un changement de modèle, de niveau de réflexion ou de vitesse.
- Les messages en file d'attente restent dans l'ordre quand l'envoi est retenté après une déconnexion, et ne sont plus perdus après un plantage de la passerelle.
- Les longues discussions conservent leur premier message lorsqu'elles sont résumées et peuvent se poursuivre après l'échec d'un résumé.
- Après un redémarrage de la passerelle, les automatisations récurrentes ne sautent plus les exécutions arrivées à échéance pendant le démarrage, et les sous-agents en cours reprennent et livrent leurs résultats.
- Sur Signal, un message que vous avez annulé ne retarde plus les messages suivants. Signal et WhatsApp retentent les messages directs quand les approbations d'appairage sont momentanément indisponibles, au lieu de les abandonner ou de demander un nouvel appairage.
- Quand Telegram refuse une pièce jointe, OpenClaw envoie quand même les autres fichiers et retente une fois celle qui a été refusée.
- Les automatisations peuvent demander à la discussion qui les a créées de réparer une vérification défaillante, pendant que leurs autres résultats continuent d'arriver.
- Sur ordinateur, faites glisser une discussion sur une autre discussion du même agent pour l'imbriquer dans la barre latérale.
- Les administrateurs peuvent enregistrer une connexion SSH pour que les agents exécutent des commandes sur un autre ordinateur. Par défaut, tout agent ayant accès aux commandes SSH peut utiliser une machine nouvellement enregistrée ; vérifiez donc les accès avant d'en enregistrer une.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // Coming from 2026.12.17 there is no state to convert: the databases
      // stay at the same schema. What moves is the Signal plugin, which is
      // released with OpenClaw and pinned to it. Doctor brings it to the new
      // release, and the helper installs the pin when doctor did not. Doctor
      // also removes the settings and state of Dreaming, which this release
      // retires.
      await migrateWithDoctor(effects)
    },
    // 2026.12.17 reads these databases as they are. Two things it does not
    // accept are put back: the Signal plugin, whose 2026.12.22 build requires
    // that OpenClaw, and the config's stamp of the release that last wrote
    // it, on which an older gateway refuses to start. Session diagnostics the
    // newer OpenClaw wrote to its separate logs are not readable by the older
    // one; the sessions themselves are. The Dreaming settings, schedule and
    // state that doctor retired on the way up are not restored.
    down: async ({ effects }) => {
      await pinPluginForDowngrade(effects, SIGNAL_PLUGIN, PREVIOUS)
      await openclawJson.merge(effects, {
        meta: { lastTouchedVersion: PREVIOUS },
      })
    },
  },
})
