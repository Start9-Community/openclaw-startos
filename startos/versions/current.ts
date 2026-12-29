import { VersionInfo } from '@start9labs/start-sdk'
import { migrateWithDoctor, prepareOpenClawDowngrade } from '../doctorMigration'

const PREVIOUS = '2026.12.22'
// SimpleX plugin 2.3.0 requires OpenClaw 2026.12.23. 2026.12.22 skips it,
// which leaves the channel without a plugin; 2.2.0 is the build it loads.
const PREVIOUS_SIMPLEX = '2.2.0'

export const current = VersionInfo.of({
  version: '2026.12.23:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.12.22 to 2026.12.23.

- A quick double-click or double-tap on "Send" no longer cancels the reply.
- Messages you write while offline stay queued when you reconnect to a busy chat and are sent once it is idle, instead of showing an error.
- Follow-up messages in busy chats are more reliable: a message sent with "Steer" is no longer left unanswered, and an automatic chat reset waits until the current reply has been delivered.
- Messages that could not be sent are retried for up to three hours. Newer messages can arrive first.
- If the primary model hits a rate limit while a long chat is being summarized, OpenClaw can use another saved account or one of your fallback models.
- After an update, an open Web UI tab that is stuck on the old version retries once by itself, so you may not need to reload it.
- On Signal, announcements delivered to groups and usernames no longer show as unconfirmed.
- OpenClaw asks for approval or blocks a shell command, according to your policy, when it detects a hidden separator that could run an extra command.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.12.22 a 2026.12.23.

- Un doble clic o doble toque rápido en «Send» ya no cancela la respuesta.
- Los mensajes escritos sin conexión permanecen en cola al reconectar con un chat ocupado y se envían cuando queda libre, en lugar de mostrar un error.
- Los mensajes de seguimiento en chats ocupados son más fiables: un mensaje enviado con «Steer» ya no queda sin respuesta, y el reinicio automático de un chat espera a que se entregue la respuesta en curso.
- Los mensajes que no se pudieron enviar se reintentan durante un máximo de tres horas. Los mensajes más recientes pueden llegar antes.
- Si el modelo principal alcanza un límite de uso mientras se resume un chat largo, OpenClaw puede usar otra cuenta guardada o uno de tus modelos de respaldo.
- Tras una actualización, una pestaña abierta de la interfaz web que se quede en la versión anterior lo reintenta una vez por sí sola, así que quizá no tengas que recargarla.
- En Signal, los anuncios entregados a grupos y nombres de usuario ya no aparecen como no confirmados.
- OpenClaw pide aprobación o bloquea un comando de shell, según tu política, cuando detecta un separador oculto que podría ejecutar un comando adicional.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.12.22 auf 2026.12.23.

- Ein schneller Doppelklick oder Doppeltipp auf „Send“ bricht die Antwort nicht mehr ab.
- Offline geschriebene Nachrichten bleiben in der Warteschlange, wenn du dich wieder mit einem beschäftigten Chat verbindest, und werden gesendet, sobald er frei ist, statt einen Fehler anzuzeigen.
- Folgenachrichten in beschäftigten Chats sind zuverlässiger: Eine mit „Steer“ gesendete Nachricht bleibt nicht mehr unbeantwortet, und das automatische Zurücksetzen eines Chats wartet, bis die laufende Antwort zugestellt ist.
- Nachrichten, die nicht gesendet werden konnten, werden bis zu drei Stunden lang erneut versucht. Neuere Nachrichten können zuerst ankommen.
- Stößt das Hauptmodell beim Zusammenfassen eines langen Chats an ein Nutzungslimit, kann OpenClaw ein anderes gespeichertes Konto oder eines deiner Ausweichmodelle verwenden.
- Nach einem Update versucht es ein geöffneter Tab der Weboberfläche, der auf der alten Version hängen bleibt, einmal selbst erneut, sodass du ihn möglicherweise nicht neu laden musst.
- In Signal werden zugestellte Ankündigungen an Gruppen und Benutzernamen nicht mehr als unbestätigt angezeigt.
- OpenClaw fragt je nach deiner Richtlinie nach einer Freigabe oder blockiert einen Shell-Befehl, wenn es ein verstecktes Trennzeichen erkennt, das einen weiteren Befehl ausführen könnte.

[Vollständige Versionshinweise](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.12.22 do 2026.12.23.

- Szybkie podwójne kliknięcie lub dotknięcie „Send” nie anuluje już odpowiedzi.
- Wiadomości napisane offline pozostają w kolejce po ponownym połączeniu z zajętym czatem i są wysyłane, gdy czat jest wolny, zamiast wyświetlać błąd.
- Kolejne wiadomości w zajętych czatach działają pewniej: wiadomość wysłana przez „Steer” nie pozostaje już bez odpowiedzi, a automatyczny reset czatu czeka na dostarczenie bieżącej odpowiedzi.
- Wiadomości, których nie udało się wysłać, są ponawiane przez maksymalnie trzy godziny. Nowsze wiadomości mogą dotrzeć wcześniej.
- Jeśli główny model osiągnie limit użycia podczas streszczania długiego czatu, OpenClaw może użyć innego zapisanego konta lub jednego z modeli zapasowych.
- Po aktualizacji otwarta karta interfejsu webowego, która utknęła na starej wersji, sama ponawia próbę jeden raz, więc być może nie trzeba jej odświeżać.
- W Signal ogłoszenia dostarczone do grup i nazw użytkowników nie są już pokazywane jako niepotwierdzone.
- OpenClaw prosi o zatwierdzenie lub blokuje polecenie powłoki, zgodnie z twoimi zasadami, gdy wykryje ukryty separator, który mógłby uruchomić dodatkowe polecenie.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.12.22 vers 2026.12.23.

- Un double-clic ou un double appui rapide sur « Send » n'annule plus la réponse.
- Les messages écrits hors ligne restent en file d'attente quand vous vous reconnectez à une discussion occupée et sont envoyés dès qu'elle est libre, au lieu d'afficher une erreur.
- Les messages de suivi dans les discussions occupées sont plus fiables : un message envoyé avec « Steer » ne reste plus sans réponse, et la réinitialisation automatique d'une discussion attend que la réponse en cours soit remise.
- Les messages qui n'ont pas pu être envoyés sont retentés pendant trois heures au maximum. Des messages plus récents peuvent arriver avant.
- Si le modèle principal atteint une limite d'utilisation pendant le résumé d'une longue discussion, OpenClaw peut utiliser un autre compte enregistré ou l'un de vos modèles de secours.
- Après une mise à jour, un onglet ouvert de l'interface web resté bloqué sur l'ancienne version réessaie une fois de lui-même ; vous n'aurez peut-être pas à le recharger.
- Sur Signal, les annonces remises à des groupes et à des noms d'utilisateur n'apparaissent plus comme non confirmées.
- OpenClaw demande une approbation ou bloque une commande shell, selon votre politique, lorsqu'il détecte un séparateur caché qui pourrait exécuter une commande supplémentaire.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // Coming from 2026.12.22 the databases stay at the same schema. With the
      // SimpleX channel on, its plugin moves to 2.3.0.
      await migrateWithDoctor(effects)
    },
    // 2026.12.22 reads these databases as they are.
    down: async ({ effects }) => {
      await prepareOpenClawDowngrade(effects, PREVIOUS, PREVIOUS_SIMPLEX)
    },
  },
})
