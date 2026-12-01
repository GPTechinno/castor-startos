import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  p2pHostId,
  p2pInterfaceId,
  p2pPort,
  p2pPreferredExternalPort,
} from './utils'

export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  const p2pMulti = sdk.MultiHost.of(effects, p2pHostId)
  const p2pOrigin = await p2pMulti.bindPort(p2pPort, {
    protocol: null,
    preferredExternalPort: p2pPreferredExternalPort,
    addSsl: null,
    secure: { ssl: false },
  })
  const p2p = sdk.createInterface(effects, {
    name: i18n('Peer Interface'),
    id: p2pInterfaceId,
    description: i18n(
      'Serves Utreexo block proofs and headers to peers over encrypted P2P (BIP324)',
    ),
    type: 'p2p',
    masked: false,
    schemeOverride: null,
    username: null,
    path: '',
    query: {},
  })

  return [await p2pOrigin.export([p2p])]
})
