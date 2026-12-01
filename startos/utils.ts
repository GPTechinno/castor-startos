import { createHash } from 'crypto'
import { createReadStream, createWriteStream } from 'fs'
import { rename, rm, stat } from 'fs/promises'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { ReadableStream } from 'stream/web'
import { sdk } from './sdk'

export const p2pHostId = 'p2p'
export const p2pInterfaceId = 'p2p'
/** Container port castor listens on for peers. */
export const p2pPort = 8333
/** Host port the P2P binding prefers; bitcoind holds 8333. */
export const p2pPreferredExternalPort = 8335

/** The hintsfile this release builds its forest from, pinned to its content. */
export const hintsUrl = 'https://hints.lab.vinteum.org/bridge_hints_mainnet'
export const hintsSha256 =
  'fc800803bb6871d73afb41948cf7f150ee7b7d7dd65a3b011770ada56176f691'
export const hintsStopHeight = 962_000

/** Where the `main` volume sits in castor's subcontainers. */
export const dataMount = '/data'
export const hintsName = 'hints'
/** castor's `DATA_DIR`: everything the forest build writes, and the steady state after it. */
export const castorDirName = 'castor'
/** `HOME` of the forest build: holds the copy of Bitcoin's block index and chainstate. */
export const kernelDirName = 'kernel'
/** Mountpoint of the JS container's read-only view of bitcoind's `public` volume. */
export const bitcoindPublicDirName = 'bitcoind-public'

export const hintsPath = `${dataMount}/${hintsName}`
export const castorDir = `${dataMount}/${castorDirName}`
export const kernelHome = `${dataMount}/${kernelDirName}`
export const bitcoindBlocksMount = '/mnt/bitcoind/blocks'
export const bitcoindChainstateMount = '/mnt/bitcoind/chainstate'

export function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(path)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
  })
}

/**
 * Downloads the pinned hintsfile onto the `main` volume unless it is already there. A broken
 * transfer resumes from the bytes already written.
 */
export async function fetchHints(): Promise<void> {
  const path = sdk.volumes.main.subpath(hintsName)
  if ((await sha256File(path).catch(() => null)) === hintsSha256) return

  const part = `${path}.part`
  for (let attempt = 1; ; attempt++) {
    try {
      const have = await stat(part).then(
        (s) => s.size,
        () => 0,
      )
      const res = await fetch(hintsUrl, {
        headers: have > 0 ? { range: `bytes=${have}-` } : {},
      })
      if (res.status !== 200 && res.status !== 206) {
        throw new Error(`HTTP ${res.status} from ${hintsUrl}`)
      }
      if (!res.body) throw new Error(`empty response from ${hintsUrl}`)
      await pipeline(
        Readable.fromWeb(res.body as ReadableStream<Uint8Array>),
        createWriteStream(part, { flags: res.status === 206 ? 'a' : 'w' }),
      )
      break
    } catch (e) {
      if (attempt >= 20) throw e
      console.warn(
        `hintsfile download interrupted (attempt ${attempt}): ${String(e)}`,
      )
      await new Promise((r) => setTimeout(r, Math.min(attempt, 6) * 5_000))
    }
  }

  const digest = await sha256File(part)
  if (digest !== hintsSha256) {
    await rm(part, { force: true })
    throw new Error(
      `hintsfile from ${hintsUrl} has SHA-256 ${digest}, expected ${hintsSha256}`,
    )
  }
  await rename(part, path)
}

/** Splits a process's output stream into lines, carrying a partial line to the next chunk. */
export function lineReader(onLine: (line: string) => void) {
  let pending = ''
  return (chunk: Buffer | string) => {
    const lines = (pending + chunk.toString()).split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) onLine(line.replace(/\x1b\[[0-9;]*m/g, ''))
  }
}
