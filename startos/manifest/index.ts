import { setupManifest } from '@start9labs/start-sdk'
import { long, short } from './i18n'

export const manifest = setupManifest({
  id: 'castor',
  title: 'Castor',
  license: 'MIT',
  packageRepo: 'https://github.com/GPTechinno/castor-startos',
  upstreamRepo: 'https://github.com/getfloresta/castor',
  marketingUrl: 'https://github.com/getfloresta/castor',
  donationUrl: null,
  description: { short, long },
  volumes: ['main'],
  images: {
    castor: {
      source: { dockerBuild: {} },
      arch: ['x86_64'],
      emulateMissing: false,
    },
  },
  hardwareRequirements: {
    ram: 16 * 1000 ** 3, // 16 GB, upstream's minimum
  },
})
