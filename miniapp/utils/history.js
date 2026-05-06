const { CUSTOM_PRESET_ID, ID_PHOTO_PRESETS, BACKGROUND_OPTIONS } = require('../config/idPhoto')

const HISTORY_STORAGE_KEY = 'history'
const MAX_HISTORY_COUNT = 30

function isKnownPreset(presetId) {
  if (presetId === CUSTOM_PRESET_ID) {
    return true
  }

  return ID_PHOTO_PRESETS.some((item) => item.id === presetId)
}

function isKnownBackground(backgroundColor) {
  return BACKGROUND_OPTIONS.some((item) => item.id === backgroundColor)
}

function canAccessFile(filePath) {
  if (!filePath) {
    return false
  }

  try {
    wx.getFileSystemManager().accessSync(filePath)
    return true
  } catch (error) {
    return false
  }
}

function canReuseImagePath(filePath) {
  if (!filePath) {
    return false
  }

  if (filePath.startsWith('/assets/')) {
    return true
  }

  return canAccessFile(filePath)
}

function normalizeHistoryRecord(record) {
  if (!record || !record.resultPath || !record.presetId || !isKnownPreset(record.presetId)) {
    return null
  }

  if (!canAccessFile(record.resultPath)) {
    return null
  }

  const exportFormat = record.exportFormat === 'png' ? 'png' : 'jpg'
  const createdAt = Number(record.createdAt) || Date.now()
  const actualSizeKb = Number(record.actualSizeKb)
  const targetKb = Number(record.targetKb)

  return {
    id: `${record.id || createdAt}`,
    thumbPath: canAccessFile(record.thumbPath) ? record.thumbPath : record.resultPath,
    resultPath: record.resultPath,
    presetId: record.presetId,
    presetLabel: record.presetLabel || '',
    backgroundColor: isKnownBackground(record.backgroundColor) ? record.backgroundColor : 'blue',
    exportFormat,
    targetKb: exportFormat === 'jpg' && targetKb > 0 ? targetKb : null,
    enhanceEnabled: !!record.enhanceEnabled,
    createdAt,
    actualSizeKb: actualSizeKb > 0 ? actualSizeKb : null,
    hitTarget: typeof record.hitTarget === 'boolean' ? record.hitTarget : null,
    requestId: record.requestId || '',
    sourceImagePath: canReuseImagePath(record.sourceImagePath) ? record.sourceImagePath : '',
    foregroundImagePath: canReuseImagePath(record.foregroundImagePath) ? record.foregroundImagePath : '',
    personBox: record.personBox || null,
    faceBox: record.faceBox || null,
    scale: Number(record.scale) > 0 ? Number(record.scale) : null,
    offsetX: Number(record.offsetX) || 0,
    offsetY: Number(record.offsetY) || 0,
    appliedCustomWidth: Number(record.appliedCustomWidth) || null,
    appliedCustomHeight: Number(record.appliedCustomHeight) || null
  }
}

function readHistory() {
  const history = wx.getStorageSync(HISTORY_STORAGE_KEY)
  if (!Array.isArray(history)) {
    return []
  }

  return history.map(normalizeHistoryRecord).filter(Boolean)
}

function writeHistory(history) {
  wx.setStorageSync(HISTORY_STORAGE_KEY, history)
}

function clearHistory() {
  writeHistory([])
  return []
}

function saveHistoryRecord(record) {
  const normalizedRecord = normalizeHistoryRecord(record)
  if (!normalizedRecord) {
    return readHistory()
  }

  const history = readHistory()
  const nextHistory = [normalizedRecord]
    .concat(history.filter((item) => item.id !== normalizedRecord.id))
    .slice(0, MAX_HISTORY_COUNT)
  writeHistory(nextHistory)
  return nextHistory
}

function findHistoryRecord(id) {
  return readHistory().find((item) => item.id === `${id}`) || null
}

function formatHistoryTime(createdAt) {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) {
    return '--'
  }

  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  const hours = `${date.getHours()}`.padStart(2, '0')
  const minutes = `${date.getMinutes()}`.padStart(2, '0')
  return `${month}-${day} ${hours}:${minutes}`
}

module.exports = {
  HISTORY_STORAGE_KEY,
  clearHistory,
  readHistory,
  writeHistory,
  saveHistoryRecord,
  findHistoryRecord,
  formatHistoryTime
}
