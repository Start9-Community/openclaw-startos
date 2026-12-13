import { sdk } from '../sdk'
import { openclawJson } from '../fileModels/openclaw.json'
import { i18n } from '../i18n'

const { InputSpec, Value } = sdk

const dmPolicies = {
  pairing: i18n('Pairing (approve code on first contact)'),
  open: i18n('Open (anyone can DM)'),
}

const inputSpec = InputSpec.of({
  botToken: Value.text({
    name: i18n('Bot Token'),
    description: i18n(
      'Telegram bot token from @BotFather. Create a bot at https://t.me/BotFather and copy the token. Leave blank to keep the current token, including a SecretRef.',
    ),
    // Optional so a blank submit keeps the current token: a SecretRef cannot be
    // shown in a text field, and re-entering it as plaintext would replace it.
    required: false,
    default: null,
    masked: true,
    placeholder: '123456789:ABCdefGHIjklMNOpqrSTUvwxYZ',
  }),
  dmPolicy: Value.select({
    name: i18n('DM Policy'),
    description: i18n(
      'Who can message your agent directly.\n- Pairing: a new contact gets a code on first contact and can chat once you approve it\n- Open: anyone can message your agent',
    ),
    default: 'pairing',
    values: dmPolicies,
  }),
})

export const connectTelegram = sdk.Action.withInput(
  'connect-telegram',

  async ({ effects }) => ({
    name: i18n('Connect Telegram'),
    description: i18n(
      'Connect a Telegram bot so you can chat with your agent from Telegram. Create a bot with @BotFather first.',
    ),
    warning: null,
    allowedStatuses: 'any',
    group: i18n('Channels'),
    visibility: 'enabled',
  }),

  inputSpec,

  async ({ effects }) => {
    const config = await openclawJson.read((c) => c).once()
    const telegram = config?.channels?.telegram

    return {
      botToken:
        typeof telegram?.botToken === 'string'
          ? telegram.botToken || undefined
          : undefined,
      dmPolicy: (telegram?.dmPolicy as 'pairing') ?? 'pairing',
    }
  },

  async ({ effects, input }) => {
    const entered = input.botToken?.trim()
    if (!entered) {
      const current = await openclawJson
        .read((c) => c.channels?.telegram?.botToken)
        .once()
      if (!current)
        throw new Error(i18n('Enter the bot token from @BotFather.'))
    }

    await openclawJson.merge(effects, {
      channels: {
        telegram: {
          enabled: true,
          // Omitted when blank, so the merge leaves the stored token (or ref) alone.
          ...(entered ? { botToken: entered } : {}),
          dmPolicy: input.dmPolicy,
        },
      },
    })

    return {
      version: '1' as const,
      title: i18n('Telegram Connected'),
      message: i18n(
        'Telegram bot configured. Restart the service for changes to take effect. DM your bot to start chatting with your agent.',
      ),
      result: null,
    }
  },
)
