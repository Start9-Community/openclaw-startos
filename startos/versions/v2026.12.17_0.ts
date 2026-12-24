import { VersionInfo } from '@start9labs/start-sdk'
import { SIGNAL_PLUGIN } from '../actions/configureSignal'
import { migrateWithDoctor } from '../doctorMigration'
import { openclawJson } from '../fileModels/openclaw.json'
import { pinPluginForDowngrade } from '../plugins'

const PREVIOUS = '2026.12.13'

export const v_2026_12_17_0 = VersionInfo.of({
  version: '2026.12.17:0',
  releaseNotes: {
    en_US: `Updates OpenClaw from 2026.12.13 to 2026.12.17.

- When a reply fails, the Web UI explains what happened and offers recovery actions in the chat.
- When a chat switches models or falls back, a divider shows where the new model picked up from a summary or recent turns.
- When a model runs out of quota, the turn can continue on your fallback model without repeating completed work.
- After a gateway restart, OpenClaw recognizes finished work and picks up results from subagents, instead of asking you to repeat a task or replying twice.
- Messages queued in web chat while the agent is busy no longer get stuck or send twice.
- WhatsApp keeps queued messages through reconnects, and Signal keeps delivering in order when one message fails to process.
- Long chats keep your requests when OpenClaw shortens the conversation.
- Large session histories open faster.

[Full upstream release notes](https://github.com/openclaw/openclaw/releases)`,
    es_ES: `Actualiza OpenClaw de 2026.12.13 a 2026.12.17.

- Cuando una respuesta falla, la interfaz web explica qué ha ocurrido y ofrece acciones de recuperación en el chat.
- Cuando un chat cambia de modelo o recurre al de respaldo, un separador muestra dónde el nuevo modelo continuó a partir de un resumen o de los turnos recientes.
- Cuando un modelo agota su cuota, el turno puede continuar en tu modelo de respaldo sin repetir el trabajo ya hecho.
- Tras un reinicio del gateway, OpenClaw reconoce el trabajo ya terminado y recoge los resultados de los subagentes, en lugar de pedirte que repitas una tarea o responder dos veces.
- Los mensajes en cola en el chat web mientras el agente está ocupado ya no se quedan atascados ni se envían dos veces.
- WhatsApp conserva los mensajes en cola durante las reconexiones, y Signal sigue entregando en orden cuando un mensaje no se puede procesar.
- Los chats largos conservan tus solicitudes cuando OpenClaw acorta la conversación.
- Los historiales de sesión grandes se abren más rápido.

[Notas de la versión completas](https://github.com/openclaw/openclaw/releases)`,
    de_DE: `Aktualisiert OpenClaw von 2026.12.13 auf 2026.12.17.

- Schlägt eine Antwort fehl, erklärt die Weboberfläche, was passiert ist, und bietet im Chat Schritte zur Wiederherstellung an.
- Wechselt ein Chat das Modell oder greift auf das Ersatzmodell zurück, zeigt eine Trennlinie, ab wo das neue Modell mit einer Zusammenfassung oder den letzten Beiträgen weitergemacht hat.
- Ist das Kontingent eines Modells aufgebraucht, kann die Anfrage auf deinem Ersatzmodell weiterlaufen, ohne bereits Erledigtes zu wiederholen.
- Nach einem Neustart des Gateways erkennt OpenClaw bereits erledigte Arbeit und übernimmt die Ergebnisse von Subagenten, statt dich um eine Wiederholung zu bitten oder doppelt zu antworten.
- Nachrichten, die im Webchat warten, während der Agent beschäftigt ist, bleiben nicht mehr hängen und werden nicht doppelt gesendet.
- WhatsApp behält wartende Nachrichten über Verbindungsabbrüche hinweg, und Signal stellt weiter in der richtigen Reihenfolge zu, wenn eine Nachricht nicht verarbeitet werden kann.
- Lange Chats behalten deine Anfragen, wenn OpenClaw die Unterhaltung kürzt.
- Große Sitzungsverläufe öffnen sich schneller.

[Vollständige Versionshinweise](https://github.com/openclaw/openclaw/releases)`,
    pl_PL: `Aktualizuje OpenClaw z 2026.12.13 do 2026.12.17.

- Gdy odpowiedź się nie powiedzie, interfejs webowy wyjaśnia, co się stało, i proponuje w czacie działania naprawcze.
- Gdy czat zmienia model lub przechodzi na zapasowy, separator pokazuje, od którego miejsca nowy model kontynuował na podstawie podsumowania lub ostatnich wypowiedzi.
- Gdy model wyczerpie limit, tura może być kontynuowana na modelu zapasowym bez powtarzania wykonanej już pracy.
- Po restarcie bramy OpenClaw rozpoznaje już wykonaną pracę i odbiera wyniki subagentów, zamiast prosić o powtórzenie zadania lub odpowiadać dwukrotnie.
- Wiadomości oczekujące w czacie webowym, gdy agent jest zajęty, nie zacinają się już i nie są wysyłane dwukrotnie.
- WhatsApp zachowuje oczekujące wiadomości podczas ponownego łączenia, a Signal nadal dostarcza je po kolei, gdy jednej nie uda się przetworzyć.
- Długie czaty zachowują Twoje prośby, gdy OpenClaw skraca rozmowę.
- Duże historie sesji otwierają się szybciej.

[Pełne informacje o wydaniu](https://github.com/openclaw/openclaw/releases)`,
    fr_FR: `Met à jour OpenClaw de 2026.12.13 vers 2026.12.17.

- Quand une réponse échoue, l'interface web explique ce qui s'est passé et propose des actions de récupération dans la discussion.
- Quand une discussion change de modèle ou bascule sur le modèle de secours, un séparateur indique à partir d'où le nouveau modèle a repris, d'après un résumé ou les derniers échanges.
- Quand un modèle épuise son quota, le tour peut se poursuivre sur votre modèle de secours sans refaire le travail déjà accompli.
- Après un redémarrage de la passerelle, OpenClaw reconnaît le travail déjà terminé et récupère les résultats des sous-agents, au lieu de vous demander de répéter une tâche ou de répondre deux fois.
- Les messages en attente dans la discussion web pendant que l'agent est occupé ne restent plus bloqués et ne sont plus envoyés deux fois.
- WhatsApp conserve les messages en attente pendant les reconnexions, et Signal continue de livrer dans l'ordre quand un message ne peut pas être traité.
- Les longues discussions conservent vos demandes quand OpenClaw raccourcit la conversation.
- Les longs historiques de session s'ouvrent plus vite.

[Notes de version complètes](https://github.com/openclaw/openclaw/releases)`,
  },
  migrations: {
    up: async ({ effects }) => {
      // 2026.12.17 moves the agent database from schema 47 to 48, and doctor
      // moves the Signal plugin, which is released with OpenClaw and pinned
      // to it; the helper installs the pin when doctor did not.
      await migrateWithDoctor(effects)
    },
    // 2026.12.13 reads these databases as they are: the state database is
    // unchanged, and OpenClaw marks agent schema 48 as readable by every build
    // from schema 43 on. As in the previous release, two things the older
    // OpenClaw does not accept are put back: the Signal plugin, whose
    // 2026.12.17 build requires that OpenClaw, and the config's stamp of the
    // release that last wrote it, on which an older gateway refuses to start.
    down: async ({ effects }) => {
      await pinPluginForDowngrade(effects, SIGNAL_PLUGIN, PREVIOUS)
      await openclawJson.merge(effects, {
        meta: { lastTouchedVersion: PREVIOUS },
      })
    },
  },
})
