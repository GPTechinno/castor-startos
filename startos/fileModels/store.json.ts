import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const shape = z.looseObject({
  /** Bitcoin's tip height when its block index was copied for the forest build. */
  copiedHeight: z.number().int().optional().catch(undefined),
  /** Whether the forest is complete, so castor runs in steady state. */
  forestBuilt: z.boolean().catch(false),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: '/store.json' },
  shape,
)
