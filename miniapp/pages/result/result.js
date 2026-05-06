const app = getApp()

const { CUSTOM_PRESET_ID, getBackgroundById, getPresetById } = require('../../config/idPhoto')
const { saveHistoryRecord } = require('../../utils/history')

function formatSizeTag(result) {
  if (result.exportFormat === 'png') {
    return result.actualSizeKb ? `PNG · ${result.actualSizeKb}KB` : 'PNG · 高保真导出'
  }

  if (!result.actualSizeKb) {
    return `JPG · 目标 ${result.targetKb}KB`
  }

  return result.hitTarget
    ? `JPG · ${result.actualSizeKb}KB / 已控制在 ${result.targetKb}KB 内`
    : `JPG · ${result.actualSizeKb}KB / 未压到 ${result.targetKb}KB`
}

function safeBackOrHome() {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    wx.navigateBack()
    return
  }

  wx.switchTab({
    url: '/pages/index/index'
  })
}

function hasEditablePreviousPage() {
  const pages = getCurrentPages()
  const previousPage = pages[pages.length - 2]
  return !!(previousPage && previousPage.route === 'pages/edit/edit')
}

Page({
  data: {
    result: null,
    backgroundLabel: '',
    sizeTag: '',
    saveHint: ''
  },

  onShow() {
    this.loadLatestResult()
  },

  loadLatestResult() {
    const latestResult = app.globalData.latestResult
    if (!latestResult) {
      wx.showToast({
        title: '没有可展示的结果',
        icon: 'none'
      })
      setTimeout(() => {
        safeBackOrHome()
      }, 800)
      return
    }

    const preset = getPresetById(latestResult.presetId)
    const exportFormat = latestResult.exportFormat === 'png' ? 'png' : 'jpg'
    const createdAt = Number(latestResult.createdAt) || Date.now()
    const presetLabel = latestResult.presetLabel || (latestResult.presetId === CUSTOM_PRESET_ID ? '自定义' : preset.label)
    const record = {
      id: `${latestResult.id || createdAt}`,
      thumbPath: latestResult.thumbPath,
      resultPath: latestResult.resultPath,
      presetId: latestResult.presetId || preset.id,
      presetLabel,
      backgroundColor: latestResult.backgroundColor,
      exportFormat,
      targetKb: exportFormat === 'jpg' ? Number(latestResult.targetKb) || null : null,
      enhanceEnabled: latestResult.enhanceEnabled,
      createdAt,
      actualSizeKb: Number(latestResult.actualSizeKb) || null,
      hitTarget: typeof latestResult.hitTarget === 'boolean' ? latestResult.hitTarget : null,
      requestId: latestResult.requestId,
      sourceImagePath: latestResult.sourceImagePath,
      foregroundImagePath: latestResult.foregroundImagePath || '',
      personBox: latestResult.personBox || null,
      faceBox: latestResult.faceBox || null,
      scale: Number(latestResult.scale) > 0 ? Number(latestResult.scale) : null,
      offsetX: Number(latestResult.offsetX) || 0,
      offsetY: Number(latestResult.offsetY) || 0,
      appliedCustomWidth: Number(latestResult.appliedCustomWidth) || null,
      appliedCustomHeight: Number(latestResult.appliedCustomHeight) || null
    }

    if (!record.resultPath || !record.presetId) {
      wx.showToast({
        title: '结果记录已失效',
        icon: 'none'
      })
      setTimeout(() => {
        safeBackOrHome()
      }, 800)
      return
    }

    this.setData({
      result: {
        ...record,
        exportFormatLabel: (record.exportFormat || '').toUpperCase(),
        enhanceLabel: record.enhanceEnabled ? '已开启' : '未开启'
      },
      backgroundLabel: getBackgroundById(record.backgroundColor).label,
      sizeTag: formatSizeTag(record),
      saveHint: record.exportFormat === 'png' ? '透明底更适合继续排版或打印，建议先保存备用。' : '建议先保存到相册，再用于报名、简历或考试提交。'
    })
  },

  saveImage() {
    const { result } = this.data
    if (!result || !result.resultPath) {
      return
    }

    wx.saveImageToPhotosAlbum({
      filePath: result.resultPath,
      success: () => {
        saveHistoryRecord({
          id: result.id,
          thumbPath: result.thumbPath,
          resultPath: result.resultPath,
          presetId: result.presetId,
          presetLabel: result.presetLabel,
          backgroundColor: result.backgroundColor,
          exportFormat: result.exportFormat,
          targetKb: result.targetKb,
          enhanceEnabled: result.enhanceEnabled,
          createdAt: result.createdAt,
          actualSizeKb: result.actualSizeKb,
          hitTarget: result.hitTarget,
          requestId: result.requestId,
          sourceImagePath: result.sourceImagePath,
          foregroundImagePath: result.foregroundImagePath,
          personBox: result.personBox,
          faceBox: result.faceBox,
          scale: result.scale,
          offsetX: result.offsetX,
          offsetY: result.offsetY,
          appliedCustomWidth: result.appliedCustomWidth,
          appliedCustomHeight: result.appliedCustomHeight
        })
        app.globalData.latestResult = {
          ...app.globalData.latestResult,
          ...result
        }
        app.bumpUserStats({ saveCount: 1 })
        wx.showToast({
          title: '已保存到相册',
          icon: 'success'
        })
      },
      fail: (error) => {
        console.error(error)
        const denied = error && error.errMsg && error.errMsg.includes('auth deny')
        wx.showModal({
          title: denied ? '没有相册权限' : '保存失败',
          content: denied ? '请在系统设置里允许访问相册后再重试。' : '图片保存失败，请稍后再试。',
          showCancel: false
        })
      }
    })
  },

  continueEditing() {
    if (hasEditablePreviousPage()) {
      wx.navigateBack()
      return
    }

    const { result } = this.data
    if (!result || (!result.sourceImagePath && !result.foregroundImagePath && !result.resultPath)) {
      wx.showToast({
        title: '这条历史记录缺少可恢复的原图',
        icon: 'none'
      })
      return
    }

    app.globalData.resumeEditState = {
      ...result,
      sourceImagePath: result.sourceImagePath || result.resultPath
    }

    wx.navigateTo({
      url: '/pages/edit/edit?mode=resume'
    })
  },

  backHome() {
    wx.switchTab({
      url: '/pages/index/index'
    })
  },

  viewHistory() {
    wx.switchTab({
      url: '/pages/history/history'
    })
  },

  onShareAppMessage() {
    const presetLabel = this.data.result && this.data.result.presetLabel
    return {
      title: presetLabel ? `${presetLabel}证件照已经准备好` : '开始制作证件照',
      path: '/pages/index/index'
    }
  }
})
