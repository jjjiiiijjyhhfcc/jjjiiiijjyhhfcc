const LOCAL_TEST_FALLBACK = {
  foregroundImagePath: '/assets/test-id-photo-foreground.png',
  personBox: {
    x: 239,
    y: 191,
    width: 754,
    height: 833
  },
  faceBox: {
    x: 432,
    y: 226,
    width: 330,
    height: 320
  },
  requestId: 'local-test-fallback',
  warnings: ['当前抠图接口未接通，已回退到本地测试前景图，仅用于联调换底和导出流程。']
}

function normalizeBox(box) {
  if (!box) {
    return null
  }

  return {
    x: Number(box.x || 0),
    y: Number(box.y || 0),
    width: Number(box.width || 0),
    height: Number(box.height || 0)
  }
}

function parseUploadResponse(data) {
  if (!data) {
    throw new Error('抠图服务返回为空')
  }

  const payload = typeof data === 'string' ? JSON.parse(data) : data
  const body = payload.data && payload.data.foregroundPngUrl ? payload.data : payload

  if (!body.foregroundPngUrl) {
    throw new Error(body.message || '抠图结果缺少透明前景图')
  }

  return {
    foregroundPngUrl: body.foregroundPngUrl,
    personBox: normalizeBox(body.personBox),
    faceBox: normalizeBox(body.faceBox),
    requestId: body.requestId || '',
    warnings: Array.isArray(body.warnings) ? body.warnings : []
  }
}

function downloadForegroundFile(url) {
  return new Promise((resolve, reject) => {
    wx.downloadFile({
      url,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.tempFilePath) {
          resolve(res.tempFilePath)
          return
        }

        reject(new Error('透明前景图下载失败'))
      },
      fail: reject
    })
  })
}

function buildLocalFallbackResult() {
  return Promise.resolve({
    foregroundImagePath: LOCAL_TEST_FALLBACK.foregroundImagePath,
    personBox: LOCAL_TEST_FALLBACK.personBox,
    faceBox: LOCAL_TEST_FALLBACK.faceBox,
    requestId: LOCAL_TEST_FALLBACK.requestId,
    warnings: LOCAL_TEST_FALLBACK.warnings
  })
}

function buildMattingError(error, apiBase) {
  const message = (error && error.errMsg) || error.message || ''
  const apiOrigin = apiBase ? apiBase.replace(/\/v1\/?$/, '') : ''

  if (message.includes('url not in domain list')) {
    return new Error(
      `当前小程序还没有配置图片处理服务的微信合法域名。请在微信小程序后台把 ${apiOrigin} 加到“uploadFile 合法域名”和“downloadFile 合法域名”后再试。`
    )
  }

  if (message.includes('ERR_CONNECTION_REFUSED')) {
    return new Error(`抠图服务连接失败，请确认当前接口 ${apiBase} 已启动，且手机和电脑在同一局域网。`)
  }

  if (message.includes('timeout')) {
    return new Error('抠图服务请求超时，请稍后重试。')
  }

  if (message.includes('download')) {
    return new Error('透明前景图下载失败，请检查抠图服务返回地址是否可访问。')
  }

  return new Error(message || '抠图失败，请重试。')
}

function shouldUseLocalFallback(app) {
  return !!(
    app &&
    app.globalData &&
    app.globalData.enableLocalMattingFallback &&
    app.globalData.envVersion === 'develop'
  )
}

function requestMatting(filePath) {
  const app = getApp()
  const apiBase = app.globalData.apiBase

  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${apiBase}/id-photo/matting`,
      filePath,
      name: 'file',
      timeout: 60000,
      formData: {
        scene: 'id-photo'
      },
      header: app.getApiHeaders(),
      success: async (res) => {
        try {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            if (shouldUseLocalFallback(app)) {
              resolve(await buildLocalFallbackResult())
              return
            }

            const body = typeof res.data === 'string' ? (() => {
              try {
                return JSON.parse(res.data)
              } catch (error) {
                return null
              }
            })() : res.data
            throw new Error((body && body.message) || '抠图服务请求失败')
          }

          const parsed = parseUploadResponse(res.data)
          const foregroundImagePath = await downloadForegroundFile(parsed.foregroundPngUrl)
          resolve({
            ...parsed,
            foregroundImagePath
          })
        } catch (error) {
          if (shouldUseLocalFallback(app)) {
            resolve(await buildLocalFallbackResult())
            return
          }

          reject(buildMattingError(error, apiBase))
        }
      },
      fail: async (error) => {
        if (shouldUseLocalFallback(app)) {
          resolve(await buildLocalFallbackResult())
          return
        }

        reject(buildMattingError(error, apiBase))
      }
    })
  })
}

module.exports = {
  requestMatting
}
