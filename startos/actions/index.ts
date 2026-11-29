import { sdk } from '../sdk'
import { approveDevices } from './approveDevices'
import { configureApiCredentials } from './configureApiCredentials'
import { connectTelegram } from './connectTelegram'
import { connectWhatsapp } from './connectWhatsapp'
import { configureSignal } from './configureSignal'
import { configureSimplex } from './configureSimplex'
// import { configureSynapse } from './configureSynapse'
import { loginToOs } from './loginToOs'
import { repairOpenclaw } from './repairOpenclaw'
import { revokeStartOsAccess } from './revokeStartOsAccess'
import { setPassword } from './setPassword'

export const actions = sdk.Actions.of()
  .addAction(setPassword)
  .addAction(configureApiCredentials)
  .addAction(connectTelegram)
  .addAction(connectWhatsapp)
  .addAction(configureSimplex)
  .addAction(configureSignal)
  // .addAction(configureSynapse)
  .addAction(loginToOs)
  .addAction(approveDevices)
  .addAction(repairOpenclaw)
  .addAction(revokeStartOsAccess)
