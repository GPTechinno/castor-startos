import { manifest as bitcoinManifest } from 'bitcoin-core-startos/startos/manifest'
import { SubContainer, T } from '@start9labs/start-sdk'
import { manifest } from './manifest'
import { cp, mkdir, readdir, rm, stat, symlink } from 'fs/promises'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  bitcoindBlocksMount,
  bitcoindChainstateMount,
  dataMount,
  hintsStopHeight,
  kernelDirName,
  kernelHome,
} from './utils'

/*
 * The forest build opens Bitcoin's data with the Bitcoin kernel, which takes write locks on the
 * block index and chainstate databases. It therefore works on copies of those two, taken while
 * Bitcoin is stopped, and reads the block files themselves through links into a read-only mount
 * of Bitcoin's volume. Bitcoin can run again as soon as the copy is done.
 */

export type CopyState =
  | { kind: 'waiting-stop' }
  | { kind: 'copying' }
  | { kind: 'behind'; height: number }

/** The mounts of the copy: Castor's volume, and Bitcoin's block files and chainstate read-only. */
export const copyMounts = sdk.Mounts.of()
  .mountVolume({
    volumeId: 'main',
    subpath: null,
    mountpoint: dataMount,
    readonly: false,
  })
  .mountDependency<typeof bitcoinManifest>({
    dependencyId: 'bitcoind',
    volumeId: 'main',
    subpath: 'blocks',
    mountpoint: bitcoindBlocksMount,
    readonly: true,
  })
  .mountDependency<typeof bitcoinManifest>({
    dependencyId: 'bitcoind',
    volumeId: 'main',
    subpath: 'chainstate',
    mountpoint: bitcoindChainstateMount,
    readonly: true,
  })

type CopyContainer = SubContainer<typeof manifest>

const kernel = sdk.volumes.main.subpath(kernelDirName)

export async function hasCopy(): Promise<boolean> {
  return stat(`${kernel}/.bitcoin/chainstate`).then(
    () => true,
    () => false,
  )
}

/**
 * Waits for Bitcoin to be stopped, copies its block index and chainstate, and returns the tip
 * height of the copy. A copy below the forest's stop height is discarded, and the next one waits
 * for Bitcoin to have run (and synced) in between.
 */
export async function copyBlockIndex(
  effects: T.Effects,
  sub: CopyContainer,
  abort: AbortSignal,
  setState: (state: CopyState) => void,
): Promise<number> {
  for (;;) {
    setState({ kind: 'waiting-stop' })
    await until(abort, async () => (await bitcoindStopped(effects)) === true)

    setState({ kind: 'copying' })
    await rm(kernel, { recursive: true, force: true })
    const height = await copyOnce(sub, abort)

    if (!(await bitcoindStopped(effects))) {
      // Started during the copy: the databases may have changed under it.
      await rm(kernel, { recursive: true, force: true })
      continue
    }
    if (height >= hintsStopHeight) return height

    await rm(kernel, { recursive: true, force: true })
    setState({ kind: 'behind', height })
    await until(abort, async () => (await bitcoindStopped(effects)) === false)
  }
}

async function copyOnce(
  sub: CopyContainer,
  abort: AbortSignal,
): Promise<number> {
  const rootfs = await sub.rootfs
  const blocks = `${rootfs}${bitcoindBlocksMount}`
  const dest = `${kernel}/.bitcoin`
  await mkdir(`${dest}/blocks`, { recursive: true })
  await cp(`${blocks}/index`, `${dest}/blocks/index`, { recursive: true })
  await cp(`${rootfs}${bitcoindChainstateMount}`, `${dest}/chainstate`, {
    recursive: true,
  })
  for (const name of await readdir(blocks)) {
    if (name === 'xor.dat') {
      await cp(`${blocks}/${name}`, `${dest}/blocks/${name}`)
    } else if (/^(blk|rev)\d+\.dat$/.test(name)) {
      await symlink(`${bitcoindBlocksMount}/${name}`, `${dest}/blocks/${name}`)
    }
  }

  // Opening the copy with the kernel checks it and reports its tip.
  const kill = new AbortController()
  abort.addEventListener('abort', () => kill.abort(), { once: true })
  const check = await sub.exec(
    [
      'bridge-hints',
      '--network',
      'bitcoin',
      '--stop-height',
      '1',
      '--progress-every',
      '0',
      '--force',
      '--output',
      '/tmp/kernel-check.hints',
    ],
    { env: { HOME: kernelHome }, timeout: null, abort: kill },
  )
  const output = check.stdout.toString() + check.stderr.toString()
  const tip = output.match(/Opened Bitcoin Core kernel chain height=(\d+)/)
  if (check.exitCode !== 0 || !tip) {
    await rm(kernel, { recursive: true, force: true })
    throw new Error(
      i18n('The copy of the block index could not be opened: ${error}', {
        error: output.trim().split('\n').slice(-3).join(' '),
      }),
    )
  }
  return Number(tip[1])
}

/** Whether Bitcoin is stopped; null when it is not installed. */
async function bitcoindStopped(effects: T.Effects): Promise<boolean | null> {
  const status = await sdk.getStatus(effects, { packageId: 'bitcoind' }).once()
  if (!status) return null
  return status.desired.main === 'stopped' && !status.started
}

async function until(
  abort: AbortSignal,
  condition: () => Promise<boolean>,
): Promise<void> {
  while (!(await condition())) {
    abort.throwIfAborted()
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
}
