export const DEFAULT_LANG = 'en_US'

const dict = {
  // main.ts
  Forest: 0,
  'Downloading the hintsfile': 1,
  'Stop Bitcoin: Castor copies its block index while Bitcoin is stopped, which takes a few minutes': 2,
  'Copying the block index of Bitcoin; keep Bitcoin stopped': 3,
  'Bitcoin is at block ${height}: start it, let it sync past block ${stop}, then stop it again': 4,
  'Preparing the forest build; Bitcoin can run again': 5,
  'Building the forest: block ${height} of ${stop}; Bitcoin can run again': 6,
  'Peer Interface': 7,
  'Castor is accepting peers': 8,
  'Castor is not accepting peers yet': 9,
  Proofs: 10,
  'Opening the forest': 11,
  'At block ${height}; Bitcoin is not answering': 12,
  'Proving each new block, at block ${height}': 13,
  'Catching up: block ${height} of ${tip}': 14,

  // blockIndex.ts
  'The copy of the block index could not be opened: ${error}': 15,

  // interfaces.ts
  'Serves Utreexo block proofs and headers to peers over encrypted P2P (BIP324)': 16,

  // dependencies.ts
  'Castor reads its blocks to build the forest, and follows its chain tip over RPC': 17,
  'Castor needs an unpruned Bitcoin with txindex enabled': 18,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
