import { sdk } from './sdk'

// The forest is hundreds of gigabytes and is rebuilt from Bitcoin, so nothing is backed up; a
// restored Castor asks for a new copy of the block index and builds its forest again.
export const { createBackup, restoreInit } = sdk.setupBackups(async () =>
  sdk.Backups.ofVolumes(),
)
