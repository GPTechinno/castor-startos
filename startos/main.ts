import { FileHelper, T } from '@start9labs/start-sdk'
import { manifest as bitcoinManifest } from 'bitcoin-core-startos/startos/manifest'
import {
  rpcCookieName,
  rpcLocalHostId,
  rpcPortLocal,
  rpcVolumeId,
} from 'bitcoin-core-startos/startos/utils'
import { mkdir, rm } from 'fs/promises'
import { CopyState, copyBlockIndex, copyMounts, hasCopy } from './blockIndex'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  bitcoindBlocksMount,
  bitcoindPublicDirName,
  castorDir,
  castorDirName,
  dataMount,
  fetchHints,
  hintsPath,
  hintsStopHeight,
  kernelDirName,
  kernelHome,
  lineReader,
  p2pPort,
} from './utils'

const dataMounts = sdk.Mounts.of().mountVolume({
  volumeId: 'main',
  subpath: null,
  mountpoint: dataMount,
  readonly: false,
})

export const main = sdk.setupMain(async ({ effects }) => {
  // The forest-done oneshot flips this, restarting main into steady state.
  const forestBuilt = await storeJson.read((s) => s.forestBuilt).const(effects)
  return forestBuilt ? serve(effects) : build(effects)
})

type BuildState =
  | { kind: 'hints' }
  | CopyState
  | { kind: 'building'; height: number | null }

/**
 * Copies Bitcoin's block index, then builds the forest from it, reading Bitcoin's block files
 * read-only. Nothing here watches bitcoind's address or cookie, so its restarts never interrupt
 * the build.
 */
async function build(effects: T.Effects) {
  let state: BuildState = { kind: 'hints' }

  return sdk.Daemons.of(effects)
    .addOneshot('hints', {
      subcontainer: null,
      exec: {
        fn: async () => {
          await fetchHints()
          return null
        },
      },
      requires: [],
    })
    .addOneshot('copy', {
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'castor' },
        copyMounts,
        'copy-sub',
      ),
      exec: {
        fn: async (sub, abort) => {
          const copied = await storeJson.read((s) => s.copiedHeight).once()
          if (copied === undefined || !(await hasCopy())) {
            const height = await copyBlockIndex(effects, sub, abort, (s) => {
              state = s
            })
            await storeJson.merge(effects, { copiedHeight: height })
          }
          state = { kind: 'building', height: null }
          return null
        },
      },
      requires: ['hints'],
    })
    .addOneshot('forest', {
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'castor' },
        dataMounts.mountDependency<typeof bitcoinManifest>({
          dependencyId: 'bitcoind',
          volumeId: 'main',
          subpath: 'blocks',
          mountpoint: bitcoindBlocksMount,
          readonly: true,
        }),
        'forest-sub',
      ),
      exec: {
        fn: async () => {
          // An interrupted build cannot be resumed: start from empty outputs.
          await rm(sdk.volumes.main.subpath(castorDirName), {
            recursive: true,
            force: true,
          })
          state = { kind: 'building', height: null }
          return {
            command: [
              'bridge',
              '--network',
              'bitcoin',
              '--build-forest',
              hintsPath,
              '--forest-no-mlock',
            ],
            env: { HOME: kernelHome, DATA_DIR: castorDir },
            onStdout: lineReader((line) => {
              const range = line.match(/acquired height range \d+\.\.=(\d+)/)
              if (range) {
                const height = Number(range[1])
                if (state.kind === 'building' && (state.height ?? 0) < height) {
                  state = { kind: 'building', height }
                }
              } else if (!line.includes('[DEBUG]')) {
                console.log(line)
              }
            }),
          }
        },
      },
      requires: ['copy'],
    })
    .addOneshot('forest-done', {
      subcontainer: null,
      exec: {
        fn: async () => {
          await rm(sdk.volumes.main.subpath(kernelDirName), {
            recursive: true,
            force: true,
          })
          await storeJson.merge(effects, {
            forestBuilt: true,
            copiedHeight: undefined,
          })
          return null
        },
      },
      requires: ['forest'],
    })
    .addHealthCheck('forest-progress', {
      ready: {
        display: i18n('Forest'),
        fn: () => ({ result: 'loading', message: buildMessage(state) }),
      },
      requires: [],
    })
}

function buildMessage(state: BuildState): string {
  switch (state.kind) {
    case 'hints':
      return i18n('Downloading the hintsfile')
    case 'waiting-stop':
      return i18n(
        'Stop Bitcoin: Castor copies its block index while Bitcoin is stopped, which takes a few minutes',
      )
    case 'copying':
      return i18n('Copying the block index of Bitcoin; keep Bitcoin stopped')
    case 'behind':
      return i18n(
        'Bitcoin is at block ${height}: start it, let it sync past block ${stop}, then stop it again',
        { height: state.height, stop: hintsStopHeight },
      )
    case 'building':
      return state.height === null
        ? i18n('Preparing the forest build; Bitcoin can run again')
        : i18n(
            'Building the forest: block ${height} of ${stop}; Bitcoin can run again',
            { height: state.height, stop: hintsStopHeight },
          )
  }
}

/** Follows the chain tip from the completed forest and serves proofs to peers. */
async function serve(effects: T.Effects) {
  // Bitcoin's own listener, not its RPC proxy, which re-renders some getblock answers itself.
  const rpcAddress = await sdk.host
    .getBridgeAddress(effects, {
      packageId: 'bitcoind',
      hostId: rpcLocalHostId,
      internalPort: rpcPortLocal,
    })
    .const()
  // A new cookie (bitcoind restarted) restarts castor, which reads its credentials once.
  const cookie = await readCookie(effects, rpcAddress)
  const separator = cookie?.indexOf(':') ?? -1
  const rpcEnv: Record<string, string> =
    rpcAddress && cookie && separator > 0
      ? {
          BITCOIN_CORE_RPC_URL: rpcAddress,
          BITCOIN_CORE_RPC_USER: cookie.slice(0, separator),
          BITCOIN_CORE_RPC_PASSWORD: cookie.slice(separator + 1),
        }
      : {}

  let provedHeight: number | null = null

  return sdk.Daemons.of(effects)
    .addOneshot('hints', {
      subcontainer: null,
      exec: {
        fn: async () => {
          await fetchHints()
          return null
        },
      },
      requires: [],
    })
    .addDaemon('castor', {
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'castor' },
        dataMounts,
        'castor-sub',
      ),
      exec: {
        fn: async () => {
          provedHeight = null
          return {
            command: [
              'bridge',
              '--network',
              'bitcoin',
              '--steady-state',
              hintsPath,
              '--forest-no-mlock',
            ],
            env: {
              DATA_DIR: castorDir,
              P2P_HOST: '[::]',
              P2P_PORT: String(p2pPort),
              ...rpcEnv,
            },
            onStdout: lineReader((line) => {
              const height =
                line.match(/steady-state height=(\d+)/) ??
                line.match(/Opened steady-state forest at height (\d+)/)
              if (height) provedHeight = Number(height[1])
              if (!line.includes('[DEBUG]')) console.log(line)
            }),
          }
        },
        sigtermTimeout: 120_000,
      },
      ready: {
        display: i18n('Peer Interface'),
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, p2pPort, {
            successMessage: i18n('Castor is accepting peers'),
            errorMessage: i18n('Castor is not accepting peers yet'),
          }),
      },
      requires: ['hints'],
    })
    .addHealthCheck('proofs', {
      ready: {
        display: i18n('Proofs'),
        fn: async () => {
          if (provedHeight === null) {
            return {
              result: 'loading',
              message: i18n('Opening the forest'),
            }
          }
          const tip =
            rpcAddress && cookie ? await blockCount(rpcAddress, cookie) : null
          if (tip === null) {
            return {
              result: 'loading',
              message: i18n('At block ${height}; Bitcoin is not answering', {
                height: provedHeight,
              }),
            }
          }
          if (provedHeight >= tip) {
            return {
              result: 'success',
              message: i18n('Proving each new block, at block ${height}', {
                height: provedHeight,
              }),
            }
          }
          return {
            result: 'loading',
            message: i18n('Catching up: block ${height} of ${tip}', {
              height: provedHeight,
              tip,
            }),
          }
        },
      },
      requires: ['castor'],
    })
}

const bitcoindPublic = sdk.volumes.main.subpath(bitcoindPublicDirName)
const cookieFile = FileHelper.string(`${bitcoindPublic}/${rpcCookieName}`)
let mountedFor: string | null = null

/** Reads bitcoind's RPC cookie from its `public` volume, mounted read-only into this container. */
async function readCookie(
  effects: T.Effects,
  rpcAddress: string | null,
): Promise<string | null> {
  if (!rpcAddress) {
    mountedFor = null
    return null
  }
  try {
    if (mountedFor !== rpcAddress) {
      await mkdir(bitcoindPublic, { recursive: true })
      await sdk.mount(effects, {
        location: bitcoindPublic,
        target: {
          packageId: 'bitcoind',
          volumeId: rpcVolumeId,
          subpath: null,
          readonly: true,
          idmap: [],
        },
      })
      mountedFor = rpcAddress
    }
    const cookie = await cookieFile.read().const(effects)
    return cookie?.trim() || null
  } catch {
    return null
  }
}

async function blockCount(
  rpcAddress: string,
  cookie: string,
): Promise<number | null> {
  try {
    const res = await fetch(`http://${rpcAddress}/`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${Buffer.from(cookie).toString('base64')}`,
      },
      body: JSON.stringify({
        jsonrpc: '1.0',
        id: 'castor',
        method: 'getblockcount',
        params: [],
      }),
      signal: AbortSignal.timeout(5_000),
    })
    const body = (await res.json()) as { result?: unknown }
    return typeof body.result === 'number' ? body.result : null
  } catch {
    return null
  }
}
