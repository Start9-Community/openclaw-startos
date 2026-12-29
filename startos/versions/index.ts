import { VersionGraph } from '@start9labs/start-sdk'
import { current } from './current'
import { v_2026_9_4_0 } from './v2026.9.4_0'
import { v_2026_11_10_0 } from './v2026.11.10_0'
import { v_2026_12_2_0 } from './v2026.12.2_0'
import { v_2026_12_4_0 } from './v2026.12.4_0'
import { v_2026_12_10_0 } from './v2026.12.10_0'
import { v_2026_12_13_0 } from './v2026.12.13_0'
import { v_2026_12_17_0 } from './v2026.12.17_0'
import { v_2026_12_22_0 } from './v2026.12.22_0'

export const versionGraph = VersionGraph.of({
  current,
  other: [
    v_2026_12_22_0,
    v_2026_12_17_0,
    v_2026_12_13_0,
    v_2026_12_10_0,
    v_2026_12_4_0,
    v_2026_12_2_0,
    v_2026_11_10_0,
    v_2026_9_4_0,
  ],
})
