const { readHistory, formatHistoryTime, findHistoryRecord } = require('../../utils/history')
const { CUSTOM_PRESET_ID, getBackgroundById, getPresetById } = require('../../config/idPhoto')

function formatSizeLabel(item) {
  if (item.exportFormat === 'png') {
    return item.actualSizeKb ? `PNG · ${item.actualSizeKb}KB` : 'PNG · 高保真'
  }

  if (item.actualSizeKb && item.targetKb) {
    return `JPG · ${item.actualSizeKb}KB / 目标 ${item.targetKb}KB`
  }

  if (item.targetKb) {
    return `JPG · 目标 ${item.targetKb}KB`
  }

  return 'JPG'
}

Page({
  data: {
    history: []
  },

  onShow() {
    this.loadHistory()
  },

  loadHistory() {
    const history = readHistory().map((item) => ({
      ...item,
      presetLabel: item.presetLabel || (item.presetId === CUSTOM_PRESET_ID ? '自定义' : getPresetById(item.presetId).label),
      backgroundLabel: getBackgroundById(item.backgroundColor).label,
      timeLabel: formatHistoryTime(item.createdAt),
      enhanceLabel: item.enhanceEnabled ? '基础增强' : '原始清爽',
      sizeLabel: formatSizeLabel(item)
    }))

    this.setData({ history })
  },

  openHistoryItem(e) {
    const id = e.currentTarget.dataset.id
    const record = findHistoryRecord(id)
    if (!record) {
      wx.showToast({
        title: '记录不存在',
        icon: 'none'
      })
      return
    }

    const app = getApp()
    app.globalData.latestResult = record
    app.globalData.resumeEditState = record
    wx.navigateTo({
      url: '/pages/result/result'
    })
  },

  createFirstPhoto() {
    wx.switchTab({
      url: '/pages/index/index'
    })
  }
})
