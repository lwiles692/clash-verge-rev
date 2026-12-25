export type { SkinPackage, SkinPaletteTokens, SkinUiPreset } from './bindings'

export {
  applySkin,
  deleteCustomSkin,
  exportSkinFile,
  importSkinFile,
  listSkins,
  saveCustomSkin,
} from './cmds'

export const SKIN_SCHEMA_VERSION = 1
export const DEFAULT_SKIN_ID = 'classic'
