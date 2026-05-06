const app = getApp()

const {
  CUSTOM_PRESET_ID,
  ID_PHOTO_PRESETS,
  BACKGROUND_OPTIONS,
  EXPORT_FORMATS,
  JPG_TARGET_KB_OPTIONS,
  DEFAULT_EDIT_STATE,
  getPresetById
} = require('../../config/idPhoto')

const { requestMatting } = require('../../services/idPhoto')
const {
  getImageInfo,
  createPreviewRenderer,
  createExportCanvasTarget,
  drawPreview,
  exportIdPhoto,
  computeInitialTransform,
  clamp
} = require('../../utils/idPhotoCanvas')

const PREVIEW_WIDTH_RPX = 620
const SCALE_MIN = 0.6
const SCALE_MAX = 2.2
const MIN_CUSTOM_SIZE = 100
const MAX_CUSTOM_SIZE = 4000
const DEFAULT_CUSTOM_PRESET = getPresetById(DEFAULT_EDIT_STATE.presetId)
const CUSTOM_PRESET_OPTION = {
  id: CUSTOM_PRESET_ID,
  label: '自定义',
  helper: '自由设置像素'
}

function getPreviewHeightRpx(preset) {
  return Math.round((PREVIEW_WIDTH_RPX * preset.height) / preset.width)
}

function waitNextTick() {
  return new Promise((resolve) => wx.nextTick(resolve))
}

function getTouchPoint(touch) {
  return {
    x: touch.pageX || touch.clientX || touch.x,
    y: touch.pageY || touch.clientY || touch.y
  }
}

function getDistance(start, end) {
  const deltaX = start.x - end.x
  const deltaY = start.y - end.y
  return Math.sqrt(deltaX * deltaX + deltaY * deltaY)
}

function toSliderValue(scale) {
  const ratio = (scale - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)
  return Math.round(clamp(ratio, 0, 1) * 100)
}

function fromSliderValue(value) {
  return Number((SCALE_MIN + (SCALE_MAX - SCALE_MIN) * (value / 100)).toFixed(2))
}

function buildCustomPreset(width, height) {
  return {
    id: CUSTOM_PRESET_ID,
    label: `自定义 ${width}×${height}`,
    width,
    height
  }
}

function normalizeResumeState(state) {
  if (!state) {
    return null
  }

  const customWidth = Number(state.appliedCustomWidth)
  const customHeight = Number(state.appliedCustomHeight)

  return {
    sourceImagePath: state.sourceImagePath || '',
    foregroundImagePath: state.foregroundImagePath || '',
    presetId: state.presetId || DEFAULT_EDIT_STATE.presetId,
    backgroundColor: state.backgroundColor || DEFAULT_EDIT_STATE.backgroundColor,
    exportFormat: state.exportFormat === 'png' ? 'png' : 'jpg',
    targetKb: Number(state.targetKb) || DEFAULT_EDIT_STATE.targetKb,
    enhanceEnabled: !!state.enhanceEnabled,
    requestId: state.requestId || '',
    warnings: Array.isArray(state.warnings) ? state.warnings : [],
    firstWarning: Array.isArray(state.warnings) && state.warnings.length > 0 ? state.warnings[0] : '',
    personBox: state.personBox || null,
    faceBox: state.faceBox || null,
    scale: Number(state.scale) > 0 ? Number(state.scale) : DEFAULT_EDIT_STATE.scale,
    offsetX: Number(state.offsetX) || 0,
    offsetY: Number(state.offsetY) || 0,
    appliedCustomWidth: customWidth || DEFAULT_CUSTOM_PRESET.width,
    appliedCustomHeight: customHeight || DEFAULT_CUSTOM_PRESET.height,
    hasCustomPresetEdited: state.presetId === CUSTOM_PRESET_ID && !!(customWidth && customHeight)
  }
}

function validateCustomSize(widthInput, heightInput) {
  const width = Number(widthInput)
  const height = Number(heightInput)

  if (!width || !height) {
    return {
      isValid: false,
      error: '请先输入完整的宽度和高度。'
    }
  }

  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return {
      isValid: false,
      error: '自定义规格只支持整数像素。'
    }
  }

  if (width < MIN_CUSTOM_SIZE || height < MIN_CUSTOM_SIZE) {
    return {
      isValid: false,
      error: `宽高建议不低于 ${MIN_CUSTOM_SIZE}px。`
    }
  }

  if (width > MAX_CUSTOM_SIZE || height > MAX_CUSTOM_SIZE) {
    return {
      isValid: false,
      error: `宽高建议不超过 ${MAX_CUSTOM_SIZE}px。`
    }
  }

  return {
    isValid: true,
    width,
    height
  }
}

Page({
  data: {
    presets: ID_PHOTO_PRESETS.concat(CUSTOM_PRESET_OPTION),
    backgroundOptions: BACKGROUND_OPTIONS,
    formatOptions: EXPORT_FORMATS,
    kbOptions: JPG_TARGET_KB_OPTIONS,
    previewWidthRpx: PREVIEW_WIDTH_RPX,
    previewHeightRpx: getPreviewHeightRpx(DEFAULT_CUSTOM_PRESET),
    loading: true,
    showDebugInfo: false,
    exporting: false,
    mattingError: '',
    firstWarning: '',
    warnings: [],
    requestId: '',
    touchHint: '拖动可调整位置，双指或滑杆可放大缩小人物',
    kbHint: 'JPG 会尽量控制在所选大小以内，方便直接提交；PNG 更适合高保真保存。',
    customWidthInput: `${DEFAULT_CUSTOM_PRESET.width}`,
    customHeightInput: `${DEFAULT_CUSTOM_PRESET.height}`,
    appliedCustomWidth: DEFAULT_CUSTOM_PRESET.width,
    appliedCustomHeight: DEFAULT_CUSTOM_PRESET.height,
    customSizeError: '',
    hasCustomPresetEdited: false,
    scaleSliderValue: toSliderValue(DEFAULT_EDIT_STATE.scale),
    ...DEFAULT_EDIT_STATE
  },

  getCurrentPreset() {
    if (this.data.presetId === CUSTOM_PRESET_ID) {
      return buildCustomPreset(this.data.appliedCustomWidth, this.data.appliedCustomHeight)
    }

    return getPresetById(this.data.presetId)
  },

  async onReady() {
    const pages = getCurrentPages()
    const currentPage = pages[pages.length - 1]
    const options = currentPage.options || {}
    const resumeState = options.mode === 'resume' ? normalizeResumeState(app.globalData.resumeEditState) : null
    const sourceImagePath = options.sourceImagePath ? decodeURIComponent(options.sourceImagePath) : ''

    await this.setupPreviewCanvas()
    this.exportCanvas = await createExportCanvasTarget(this, '#exportCanvas')
    this.setData({ showDebugInfo: app.globalData.envVersion === 'develop' })

    if (resumeState) {
      await this.restoreResumeState(resumeState)
      return
    }

    this.setData({ sourceImagePath })
    if (sourceImagePath) {
      await this.runMatting(sourceImagePath)
      return
    }

    this.setData({
      loading: false,
      mattingError: '请先从首页上传一张正面人像照片。'
    })
  },

  async restoreResumeState(resumeState) {
    this.personBox = resumeState.personBox
    this.faceBox = resumeState.faceBox
    const preset = resumeState.presetId === CUSTOM_PRESET_ID
      ? buildCustomPreset(resumeState.appliedCustomWidth, resumeState.appliedCustomHeight)
      : getPresetById(resumeState.presetId)

    await new Promise((resolve) => {
      this.setData(
        {
          sourceImagePath: resumeState.sourceImagePath,
          foregroundImagePath: resumeState.foregroundImagePath,
          presetId: resumeState.presetId,
          backgroundColor: resumeState.backgroundColor,
          exportFormat: resumeState.exportFormat,
          targetKb: resumeState.targetKb,
          enhanceEnabled: resumeState.enhanceEnabled,
          requestId: resumeState.requestId,
          warnings: resumeState.warnings,
          firstWarning: resumeState.firstWarning,
          appliedCustomWidth: resumeState.appliedCustomWidth,
          appliedCustomHeight: resumeState.appliedCustomHeight,
          customWidthInput: `${resumeState.appliedCustomWidth}`,
          customHeightInput: `${resumeState.appliedCustomHeight}`,
          hasCustomPresetEdited: resumeState.hasCustomPresetEdited,
          customSizeError: '',
          previewHeightRpx: getPreviewHeightRpx(preset),
          loading: true,
          mattingError: ''
        },
        resolve
      )
    })

    await waitNextTick()
    await this.setupPreviewCanvas()

    if (resumeState.foregroundImagePath) {
      try {
        this.sourceInfo = null
        if (resumeState.sourceImagePath) {
          try {
            this.sourceInfo = await getImageInfo(resumeState.sourceImagePath)
          } catch (error) {
            this.sourceInfo = null
          }
        }
        this.previewImage = null
        this.previewImagePath = ''
        await this.loadForegroundAsset()
        this.setData(
          {
            scale: resumeState.scale,
            offsetX: resumeState.offsetX,
            offsetY: resumeState.offsetY,
            scaleSliderValue: toSliderValue(resumeState.scale),
            loading: false
          },
          () => this.renderPreview()
        )
        return
      } catch (error) {
        console.warn('恢复历史前景图失败，尝试重新抠图', error)
      }
    }

    if (resumeState.sourceImagePath) {
      await this.runMatting(resumeState.sourceImagePath)
      this.updateTransform({
        scale: resumeState.scale,
        offsetX: resumeState.offsetX,
        offsetY: resumeState.offsetY
      })
      return
    }

    this.setData({
      loading: false,
      mattingError: '这条历史记录缺少可恢复的原图，请重新上传照片。'
    })
  },

  async setupPreviewCanvas() {
    const preset = this.getCurrentPreset()
    this.previewRenderer = await createPreviewRenderer(this, '#editorCanvas', preset)
    this.previewWidth = this.previewRenderer.width
    this.previewHeight = this.previewRenderer.height
  },

  async refreshPreviewCanvas() {
    const preset = this.getCurrentPreset()
    this.setData({
      previewHeightRpx: getPreviewHeightRpx(preset)
    })
    await waitNextTick()
    await this.setupPreviewCanvas()
    await this.loadForegroundAsset()
    this.renderPreview()
  },

  async resetTransformForCurrentPreset() {
    if (!(this.foregroundInfo || this.sourceInfo)) {
      return
    }

    const initialTransform = computeInitialTransform(
      this.foregroundInfo || this.sourceInfo,
      this.personBox,
      this.previewWidth,
      this.previewHeight
    )

    await new Promise((resolve) => {
      this.setData(
        {
          scale: initialTransform.scale,
          offsetX: initialTransform.offsetX,
          offsetY: initialTransform.offsetY,
          scaleSliderValue: toSliderValue(initialTransform.scale)
        },
        () => {
          this.renderPreview()
          resolve()
        }
      )
    })
  },

  async loadForegroundAsset() {
    if (!this.data.foregroundImagePath || !this.previewRenderer) {
      return
    }

    if (this.previewImage && this.previewImagePath === this.data.foregroundImagePath) {
      return
    }

    this.foregroundInfo = await getImageInfo(this.data.foregroundImagePath)

    const image = this.previewRenderer.canvas.createImage()
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = reject
      image.src = this.data.foregroundImagePath
    })

    this.previewImage = image
    this.previewImagePath = this.data.foregroundImagePath
  },

  async runMatting(filePath) {
    this.setData({
      loading: true,
      mattingError: '',
      firstWarning: '',
      warnings: [],
      sourceImagePath: filePath
    })
    wx.showLoading({ title: '智能抠图中...' })

    try {
      this.sourceInfo = await getImageInfo(filePath)

      const result = await requestMatting(filePath)
      this.personBox = result.personBox
      this.faceBox = result.faceBox

      this.setData({
        foregroundImagePath: result.foregroundImagePath,
        warnings: result.warnings,
        firstWarning: result.warnings[0] || '',
        requestId: result.requestId || ''
      })

      this.previewImage = null
      this.previewImagePath = ''
      await this.loadForegroundAsset()
      this.setData({ loading: false })
      await this.resetTransformForCurrentPreset()

      app.bumpUserStats({ mattingCount: 1 })
    } catch (error) {
      console.error(error)
      this.setData({
        loading: false,
        mattingError: error.message || '抠图失败，请重试。'
      })
      wx.showToast({
        title: '抠图失败，请重试',
        icon: 'none'
      })
    } finally {
      wx.hideLoading()
    }
  },

  renderPreview() {
    if (!this.previewRenderer || !this.previewImage || !this.foregroundInfo) {
      return
    }

    drawPreview({
      ctx: this.previewRenderer.ctx,
      canvasWidth: this.previewRenderer.width,
      canvasHeight: this.previewRenderer.height,
      preset: this.getCurrentPreset(),
      state: {
        backgroundColor: this.data.backgroundColor,
        enhanceEnabled: this.data.enhanceEnabled,
        scale: this.data.scale,
        offsetX: this.data.offsetX,
        offsetY: this.data.offsetY
      },
      foregroundImage: this.previewImage,
      foregroundInfo: this.foregroundInfo
    })
  },

  updateTransform(partial) {
    const nextScale = partial.scale == null ? this.data.scale : clamp(partial.scale, SCALE_MIN, SCALE_MAX)
    const nextOffsetX = partial.offsetX == null ? this.data.offsetX : partial.offsetX
    const nextOffsetY = partial.offsetY == null ? this.data.offsetY : partial.offsetY

    this.setData(
      {
        scale: nextScale,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
        scaleSliderValue: toSliderValue(nextScale)
      },
      () => this.renderPreview()
    )
  },

  async chooseNewImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        const nextPath = res.tempFilePaths[0]
        this.previewImage = null
        this.previewImagePath = ''
        await this.runMatting(nextPath)
      }
    })
  },

  retryMatting() {
    if (this.data.sourceImagePath) {
      this.runMatting(this.data.sourceImagePath)
    }
  },

  async selectPreset(e) {
    const presetId = e.currentTarget.dataset.id
    if (!presetId || presetId === this.data.presetId) {
      return
    }

    const nextData = {
      presetId,
      customSizeError: ''
    }

    if (presetId === CUSTOM_PRESET_ID) {
      const previousPreset = getPresetById(this.data.presetId)
      const nextWidth = this.data.hasCustomPresetEdited ? this.data.appliedCustomWidth : previousPreset.width
      const nextHeight = this.data.hasCustomPresetEdited ? this.data.appliedCustomHeight : previousPreset.height
      nextData.customWidthInput = `${nextWidth}`
      nextData.customHeightInput = `${nextHeight}`
      nextData.appliedCustomWidth = nextWidth
      nextData.appliedCustomHeight = nextHeight
    }

    await new Promise((resolve) => {
      this.setData(nextData, resolve)
    })
    await this.refreshPreviewCanvas()
    await this.resetTransformForCurrentPreset()
  },

  handleCustomWidthInput(e) {
    this.setData({
      customWidthInput: (e.detail.value || '').replace(/[^\d]/g, ''),
      customSizeError: ''
    })
  },

  handleCustomHeightInput(e) {
    this.setData({
      customHeightInput: (e.detail.value || '').replace(/[^\d]/g, ''),
      customSizeError: ''
    })
  },

  async applyCustomPreset() {
    const validation = validateCustomSize(this.data.customWidthInput, this.data.customHeightInput)
    if (!validation.isValid) {
      this.setData({ customSizeError: validation.error })
      wx.showToast({
        title: validation.error,
        icon: 'none'
      })
      return
    }

    await new Promise((resolve) => {
      this.setData(
        {
          appliedCustomWidth: validation.width,
          appliedCustomHeight: validation.height,
          customWidthInput: `${validation.width}`,
          customHeightInput: `${validation.height}`,
          customSizeError: '',
          hasCustomPresetEdited: true
        },
        resolve
      )
    })

    await this.refreshPreviewCanvas()
    await this.resetTransformForCurrentPreset()
    wx.showToast({
      title: '已应用自定义规格',
      icon: 'none'
    })
  },

  selectBackground(e) {
    const backgroundColor = e.currentTarget.dataset.id
    if (!backgroundColor) {
      return
    }

    const nextData = { backgroundColor }
    if (backgroundColor === 'transparent' && this.data.exportFormat !== 'png') {
      nextData.exportFormat = 'png'
      wx.showToast({
        title: '透明底已切换为 PNG',
        icon: 'none'
      })
    }

    this.setData(nextData, () => this.renderPreview())
  },

  selectFormat(e) {
    const exportFormat = e.currentTarget.dataset.id
    if (!exportFormat || exportFormat === this.data.exportFormat) {
      return
    }

    const nextData = { exportFormat }
    if (exportFormat === 'jpg' && this.data.backgroundColor === 'transparent') {
      nextData.backgroundColor = 'blue'
      wx.showToast({
        title: 'JPG 不支持透明底，已切回蓝底',
        icon: 'none'
      })
    }

    this.setData(nextData, () => this.renderPreview())
  },

  selectTargetKb(e) {
    const targetKb = Number(e.currentTarget.dataset.id)
    if (!targetKb) {
      return
    }

    this.setData({ targetKb })
  },

  toggleEnhance(e) {
    this.setData(
      {
        enhanceEnabled: !!e.detail.value
      },
      () => this.renderPreview()
    )
  },

  handleScaleChange(e) {
    this.updateTransform({
      scale: fromSliderValue(Number(e.detail.value))
    })
  },

  handleTouchStart(e) {
    if (!this.data.foregroundImagePath) {
      return
    }

    const touches = e.touches || []
    if (touches.length === 1) {
      const point = getTouchPoint(touches[0])
      this.dragState = {
        startX: point.x,
        startY: point.y,
        offsetX: this.data.offsetX,
        offsetY: this.data.offsetY
      }
      this.pinchState = null
      return
    }

    if (touches.length === 2) {
      const start = getTouchPoint(touches[0])
      const end = getTouchPoint(touches[1])
      this.pinchState = {
        distance: getDistance(start, end),
        scale: this.data.scale
      }
      this.dragState = null
    }
  },

  handleTouchMove(e) {
    if (!this.data.foregroundImagePath) {
      return
    }

    const touches = e.touches || []
    if (touches.length === 2 && this.pinchState) {
      const start = getTouchPoint(touches[0])
      const end = getTouchPoint(touches[1])
      const nextDistance = getDistance(start, end)
      const ratio = nextDistance / this.pinchState.distance
      this.updateTransform({
        scale: this.pinchState.scale * ratio
      })
      return
    }

    if (touches.length === 1 && this.dragState) {
      const point = getTouchPoint(touches[0])
      this.updateTransform({
        offsetX: this.dragState.offsetX + point.x - this.dragState.startX,
        offsetY: this.dragState.offsetY + point.y - this.dragState.startY
      })
    }
  },

  handleTouchEnd() {
    this.dragState = null
    this.pinchState = null
  },

  async resetAdjustments() {
    await this.resetTransformForCurrentPreset()
    wx.showToast({
      title: '已恢复默认构图',
      icon: 'none'
    })
  },

  persistResultFile(tempFilePath) {
    return new Promise((resolve) => {
      wx.saveFile({
        tempFilePath,
        success: (res) => {
          resolve(res.savedFilePath || tempFilePath)
        },
        fail: () => {
          resolve(tempFilePath)
        }
      })
    })
  },

  async exportPhoto() {
    if (!this.data.foregroundImagePath || this.data.loading || this.data.exporting) {
      return
    }

    this.setData({ exporting: true })
    wx.showLoading({ title: '生成证件照...' })

    try {
      const preset = this.getCurrentPreset()
      const sourceImagePath = await this.persistResultFile(this.data.sourceImagePath)
      const foregroundImagePath = await this.persistResultFile(this.data.foregroundImagePath)
      const result = await exportIdPhoto({
        preset,
        state: {
          backgroundColor: this.data.backgroundColor,
          exportFormat: this.data.exportFormat,
          targetKb: this.data.targetKb,
          enhanceEnabled: this.data.enhanceEnabled,
          scale: this.data.scale,
          offsetX: this.data.offsetX,
          offsetY: this.data.offsetY
        },
        foregroundPath: this.data.foregroundImagePath,
        previewWidth: this.previewWidth,
        previewHeight: this.previewHeight,
        foregroundInfo: this.foregroundInfo,
        exportCanvas: this.exportCanvas
      })

      const resultPath = await this.persistResultFile(result.tempFilePath)
      const createdAt = Date.now()

      app.globalData.latestResult = {
        sourceImagePath,
        foregroundImagePath,
        thumbPath: resultPath,
        resultPath,
        presetId: preset.id,
        presetLabel: preset.label,
        backgroundColor: this.data.backgroundColor,
        exportFormat: this.data.exportFormat,
        targetKb: this.data.exportFormat === 'jpg' ? this.data.targetKb : null,
        enhanceEnabled: this.data.enhanceEnabled,
        createdAt,
        actualSizeKb: Math.max(1, Math.round(result.size / 1024)),
        hitTarget: result.hitTarget,
        requestId: this.data.requestId,
        personBox: this.personBox || null,
        faceBox: this.faceBox || null,
        scale: this.data.scale,
        offsetX: this.data.offsetX,
        offsetY: this.data.offsetY,
        appliedCustomWidth: preset.id === CUSTOM_PRESET_ID ? this.data.appliedCustomWidth : null,
        appliedCustomHeight: preset.id === CUSTOM_PRESET_ID ? this.data.appliedCustomHeight : null
      }

      app.bumpUserStats({
        exportCount: 1
      })

      wx.navigateTo({
        url: '/pages/result/result'
      })
    } catch (error) {
      console.error(error)
      wx.showToast({
        title: error.message || '生成失败，请重试',
        icon: 'none'
      })
    } finally {
      this.setData({ exporting: false })
      wx.hideLoading()
    }
  }
})
