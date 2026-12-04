import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  doctorNeedsUpdateRepair,
  doctorPendingUpdateRepairPlugins,
  doctorPluginLoadFailures,
  updateRepairJsonFailure,
} from '../startos/doctorOutput.ts'

const fixture = await readFile(
  new URL('fixtures/pending-codex-update-repair.txt', import.meta.url),
  'utf8',
)

test('recognizes the real pending Codex convergence diagnostic', () => {
  assert.deepEqual(doctorPendingUpdateRepairPlugins(fixture), ['codex'])
  assert.equal(doctorNeedsUpdateRepair(fixture), true)
  assert.deepEqual(doctorPluginLoadFailures(fixture), [])
})

test('requires both repair markers on the same diagnostic line', () => {
  const split = [
    '[state-migrations] Plugin "codex" data/settings upgrade is unfinished:',
    'action="openclaw update repair" status=pending',
  ].join('\n')
  assert.deepEqual(doctorPendingUpdateRepairPlugins(split), [])
})

test('extracts each pending plugin and ignores ANSI decoration', () => {
  const pending = (id) =>
    `\u001b[31m[state-migrations] Plugin "${id}" data/settings upgrade is unfinished: reason action="openclaw update repair" status=pending\u001b[0m`
  assert.deepEqual(
    doctorPendingUpdateRepairPlugins(
      `${pending('codex')}\n${pending('brave')}`,
    ),
    ['codex', 'brave'],
  )
})

test('keeps load failures and pending convergence independently visible', () => {
  const loadFailure = [
    'Doctor finished with plugin load errors',
    '[plugins] signal failed during load',
    fixture,
  ].join('\n')
  assert.deepEqual(doctorPluginLoadFailures(loadFailure), ['signal'])
  assert.deepEqual(doctorPendingUpdateRepairPlugins(loadFailure), ['codex'])
})

test('recognizes convergence that appears only after a plugin upgrade', () => {
  const beforeUpgrade = [
    'Doctor finished with plugin load errors',
    '[plugins] signal failed during load',
  ].join('\n')
  assert.equal(doctorNeedsUpdateRepair(beforeUpgrade), false)
  assert.equal(doctorNeedsUpdateRepair(fixture), true)
})

test('accepts completed repair with clean plugins and nonfatal doctor warnings', () => {
  const result = {
    status: 'warning',
    coreUpdate: 'completed',
    postUpdate: {
      doctor: { status: 'warning', warnings: ['gateway.mode is unset'] },
      plugins: {
        status: 'ok',
        warnings: [],
        sync: { warnings: [], errors: [] },
        integrityDrifts: [],
      },
    },
  }
  assert.equal(updateRepairJsonFailure(JSON.stringify(result)), null)
})

test('rejects pending core work and unresolved plugin consent', () => {
  const pending = {
    status: 'warning',
    coreUpdate: 'pending',
    postUpdate: { plugins: { status: 'ok', warnings: [] } },
  }
  assert.match(updateRepairJsonFailure(JSON.stringify(pending)), /coreUpdate/)

  const consent = {
    status: 'warning',
    coreUpdate: 'completed',
    postUpdate: {
      plugins: {
        status: 'warning',
        warnings: ['PLUGIN_CAPABILITY_CONSENT_REQUIRED'],
        sync: { warnings: [], errors: [] },
        integrityDrifts: [],
      },
    },
  }
  assert.match(
    updateRepairJsonFailure(JSON.stringify(consent)),
    /plugin status/,
  )
})

test('rejects malformed or incomplete structured repair output', () => {
  assert.match(updateRepairJsonFailure('not json'), /valid JSON/)
  assert.match(
    updateRepairJsonFailure(
      JSON.stringify({ status: 'ok', coreUpdate: 'completed' }),
    ),
    /post-update convergence/,
  )
  assert.match(
    updateRepairJsonFailure(
      JSON.stringify({
        status: 'ok',
        coreUpdate: 'completed',
        postUpdate: { plugins: { status: 'ok' } },
      }),
    ),
    /plugin warnings/,
  )
  assert.match(
    updateRepairJsonFailure(
      JSON.stringify({
        status: 'ok',
        coreUpdate: 'completed',
        postUpdate: { plugins: { status: 'ok', warnings: [] } },
      }),
    ),
    /plugin synchronization/,
  )
  assert.match(
    updateRepairJsonFailure(
      JSON.stringify({
        status: 'warning',
        coreUpdate: 'completed',
        postUpdate: {
          plugins: {
            status: 'ok',
            warnings: [],
            sync: { warnings: [], errors: ['payload mismatch'] },
            integrityDrifts: [],
          },
        },
      }),
    ),
    /synchronization errors/,
  )

  assert.match(
    updateRepairJsonFailure(
      JSON.stringify({
        status: 'ok',
        coreUpdate: 'completed',
        postUpdate: {
          plugins: {
            status: 'ok',
            warnings: [],
            sync: { warnings: [], errors: [] },
          },
        },
      }),
    ),
    /integrity drift/,
  )
})
