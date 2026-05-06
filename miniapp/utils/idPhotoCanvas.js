const { getBackgroundById } = require('../config/idPhoto')

function getImageInfo(src) {
  return new Promise((resolve, reject) => {
    wx.getImageInfo({
      src,
      success: resolve,
      fail: reject
    })
  })
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function getCanvasNode(page, selector = '#editorCanvas') {
  return new Promise((resolve, reject) => {
    const query = wx.createSelectorQuery().in(page)
    query
      .select(selector)
      .fields({ node: true, size: true })
      .exec((res) => {
        const item = res && res[0]
        if (!item || !item.node) {
          reject(new Error('未找到预览画布'))
          return
        }
        resolve(item)
      })
  })
}

async function createPreviewRenderer(page, selector, preset) {
  const canvasInfo = await getCanvasNode(page, selector)
  const canvas = canvasInfo.node
  const ctx = canvas.getContext('2d')
  const dpr = wx.getSystemInfoSync().pixelRatio || 1

  canvas.width = canvasInfo.width * dpr
  canvas.height = canvasInfo.height * dpr
  ctx.scale(dpr, dpr)

  return {
    canvas,
    ctx,
    width: canvasInfo.width,
    height: canvasInfo.height,
    ratio: preset.width / preset.height
  }
}

async function createExportCanvasTarget(page, selector = '#exportCanvas') {
  const canvasInfo = await getCanvasNode(page, selector)
  return canvasInfo.node
}

function buildDrawLayout(state, preset, foregroundInfo, stageWidth, stageHeight) {
  const displayWidth = foregroundInfo.width * state.scale
  const displayHeight = foregroundInfo.height * state.scale
  const centerX = stageWidth / 2 + state.offsetX
  const centerY = stageHeight / 2 + state.offsetY

  return {
    drawX: centerX - displayWidth / 2,
    drawY: centerY - displayHeight / 2,
    drawWidth: displayWidth,
    drawHeight: displayHeight,
    outputScaleX: preset.width / stageWidth,
    outputScaleY: preset.height / stageHeight
  }
}

function applyEnhance(ctx, width, height) {
  ctx.save()
  ctx.globalAlpha = 0.06
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

function drawPreview({ ctx, canvasWidth, canvasHeight, preset, state, foregroundImage, foregroundInfo }) {
  const background = getBackgroundById(state.backgroundColor)
  ctx.clearRect(0, 0, canvasWidth, canvasHeight)

  if (background.id !== 'transparent') {
    ctx.fillStyle = background.color
    ctx.fillRect(0, 0, canvasWidth, canvasHeight)
  }

  const layout = buildDrawLayout(state, preset, foregroundInfo, canvasWidth, canvasHeight)
  ctx.save()
  if (state.enhanceEnabled && 'filter' in ctx) {
    ctx.filter = 'brightness(1.05) contrast(1.06) saturate(1.03)'
  }
  ctx.drawImage(foregroundImage, layout.drawX, layout.drawY, layout.drawWidth, layout.drawHeight)
  ctx.restore()

  if (state.enhanceEnabled) {
    applyEnhance(ctx, canvasWidth, canvasHeight)
  }

  return layout
}

async function createOffscreenCanvas(width, height) {
  if (wx.createOffscreenCanvas) {
    return wx.createOffscreenCanvas({ type: '2d', width, height })
  }

  throw new Error('当前基础库不支持离屏画布导出')
}

function canvasToTempFilePath(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({
      canvas,
      fileType: type,
      quality,
      success: (res) => resolve(res.tempFilePath),
      fail: reject
    })
  })
}

function getFileSize(filePath) {
  const stats = wx.getFileSystemManager().statSync(filePath)
  return stats.size
}

async function exportWithTargetKb(canvas, targetKb) {
  const targetBytes = targetKb * 1024
  let low = 0.45
  let high = 1
  let bestPath = ''
  let bestSize = Number.MAX_SAFE_INTEGER

  for (let index = 0; index < 7; index += 1) {
    const quality = Number(((low + high) / 2).toFixed(2))
    const tempFilePath = await canvasToTempFilePath(canvas, 'jpg', quality)
    const size = getFileSize(tempFilePath)

    if (size <= targetBytes) {
      bestPath = tempFilePath
      bestSize = size
      low = quality
    } else {
      if (size < bestSize) {
        bestPath = tempFilePath
        bestSize = size
      }
      high = quality
    }
  }

  if (!bestPath) {
    bestPath = await canvasToTempFilePath(canvas, 'jpg', 0.42)
    bestSize = getFileSize(bestPath)
  }

  return {
    tempFilePath: bestPath,
    size: bestSize,
    hitTarget: bestSize <= targetBytes
  }
}

async function exportIdPhoto({ preset, state, foregroundPath, previewWidth, previewHeight, foregroundInfo, exportCanvas }) {
  const canvas = exportCanvas || await createOffscreenCanvas(preset.width, preset.height)
  const ctx = canvas.getContext('2d')
  canvas.width = preset.width
  canvas.height = preset.height
  const image = canvas.createImage()

  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = reject
    image.src = foregroundPath
  })

  const background = getBackgroundById(state.backgroundColor)
  if (background.id !== 'transparent') {
    ctx.fillStyle = background.color
    ctx.fillRect(0, 0, preset.width, preset.height)
  } else {
    ctx.clearRect(0, 0, preset.width, preset.height)
  }

  const layout = buildDrawLayout(state, preset, foregroundInfo, previewWidth, previewHeight)
  ctx.save()
  if (state.enhanceEnabled && 'filter' in ctx) {
    ctx.filter = 'brightness(1.05) contrast(1.06) saturate(1.03)'
  }
  ctx.drawImage(
    image,
    layout.drawX * layout.outputScaleX,
    layout.drawY * layout.outputScaleY,
    layout.drawWidth * layout.outputScaleX,
    layout.drawHeight * layout.outputScaleY
  )
  ctx.restore()

  if (state.enhanceEnabled) {
    applyEnhance(ctx, preset.width, preset.height)
  }

  if (state.exportFormat === 'png') {
    const tempFilePath = await canvasToTempFilePath(canvas, 'png', 1)
    return {
      tempFilePath,
      size: getFileSize(tempFilePath),
      hitTarget: false
    }
  }

  return exportWithTargetKb(canvas, state.targetKb)
}

function computeInitialTransform(sourceInfo, personBox, stageWidth, stageHeight) {
  if (!sourceInfo) {
    return { scale: 1, offsetX: 0, offsetY: 0 }
  }

  const presetRatio = stageWidth / stageHeight
  const sourceRatio = sourceInfo.width / sourceInfo.height
  const fitScale = sourceRatio > presetRatio ? stageHeight / sourceInfo.height : stageWidth / sourceInfo.width

  if (!personBox || !personBox.width || !personBox.height) {
    return { scale: fitScale, offsetX: 0, offsetY: 0 }
  }

  const desiredPersonHeight = stageHeight * 0.78
  const scale = clamp(desiredPersonHeight / personBox.height, fitScale, fitScale * 2.4)
  const sourceCenterX = personBox.x + personBox.width / 2
  const sourceCenterY = personBox.y + personBox.height / 2

  return {
    scale,
    offsetX: (sourceInfo.width / 2 - sourceCenterX) * scale,
    offsetY: (sourceInfo.height * 0.5 - sourceCenterY) * scale
  }
}

module.exports = {
  getImageInfo,
  createPreviewRenderer,
  createExportCanvasTarget,
  drawPreview,
  exportIdPhoto,
  computeInitialTransform,
  clamp
}
