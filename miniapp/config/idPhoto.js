const CUSTOM_PRESET_ID = 'custom'

const ID_PHOTO_PRESETS = [
  { id: 'small-one-inch', label: '小一寸', width: 260, height: 378 },
  { id: 'one-inch', label: '一寸', width: 295, height: 413 },
  { id: 'two-inch', label: '二寸', width: 413, height: 579 },
  { id: 'large-two-inch', label: '大二寸', width: 413, height: 626 }
]

const BACKGROUND_OPTIONS = [
  { id: 'red', label: '红底', color: '#D9423A' },
  { id: 'white', label: '白底', color: '#FFFFFF' },
  { id: 'blue', label: '蓝底', color: '#2F68F6' },
  { id: 'transparent', label: '透明', color: 'transparent' }
]

const EXPORT_FORMATS = [
  { id: 'jpg', label: 'JPG' },
  { id: 'png', label: 'PNG' }
]

const JPG_TARGET_KB_OPTIONS = [
  { id: 20, label: '20KB' },
  { id: 50, label: '50KB' },
  { id: 100, label: '100KB' },
  { id: 200, label: '200KB' },
  { id: 300, label: '300KB' },
  { id: 500, label: '500KB' },
  { id: 800, label: '800KB' }
]

const DEFAULT_EDIT_STATE = {
  sourceImagePath: '',
  foregroundImagePath: '',
  presetId: ID_PHOTO_PRESETS[1].id,
  backgroundColor: BACKGROUND_OPTIONS[2].id,
  exportFormat: EXPORT_FORMATS[0].id,
  targetKb: JPG_TARGET_KB_OPTIONS[2].id,
  enhanceEnabled: true,
  scale: 1,
  offsetX: 0,
  offsetY: 0
}

function getPresetById(presetId) {
  return ID_PHOTO_PRESETS.find((item) => item.id === presetId) || ID_PHOTO_PRESETS[0]
}

function getBackgroundById(backgroundId) {
  return BACKGROUND_OPTIONS.find((item) => item.id === backgroundId) || BACKGROUND_OPTIONS[0]
}

module.exports = {
  CUSTOM_PRESET_ID,
  ID_PHOTO_PRESETS,
  BACKGROUND_OPTIONS,
  EXPORT_FORMATS,
  JPG_TARGET_KB_OPTIONS,
  DEFAULT_EDIT_STATE,
  getPresetById,
  getBackgroundById
}
