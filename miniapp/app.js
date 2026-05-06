App({
  globalData: {
    apiBase: 'https://replace-with-your-wechat-cloud-host.example.com/v1',
    apiBaseDevelopDesktop: 'http://127.0.0.1:61881/v1',
    apiBaseDevelopDevice: 'http://172.27.234.241:61881/v1',
    apiBaseRelease: 'https://replace-with-your-wechat-cloud-host.example.com/v1',
    apiKey: 'sk-vSswzW39Wi2BzY78jFcXfq9YwxpgmhUXpFE7ZuB9mCv2rSQN',
    cloudEnv: 'cloud1-xxxx',
    latestResult: null,
    resumeEditState: null,
    enableLocalMattingFallback: true,
    envVersion: 'release',
    platform: 'unknown'
  },

  onLaunch() {
    const { cloudEnv } = this.globalData

    if (wx.cloud && cloudEnv && cloudEnv !== 'cloud1-xxxx') {
      wx.cloud.init({
        env: cloudEnv,
        traceUser: true
      })
    }

    if (wx.getAccountInfoSync) {
      try {
        const accountInfo = wx.getAccountInfoSync()
        this.globalData.envVersion = accountInfo.miniProgram.envVersion || 'release'
      } catch (error) {
        console.warn('读取运行环境失败，默认按 release 处理', error)
      }
    }

    if (wx.getSystemInfoSync) {
      try {
        const systemInfo = wx.getSystemInfoSync()
        this.globalData.platform = systemInfo.platform || 'unknown'
      } catch (error) {
        console.warn('读取设备平台失败，默认按 unknown 处理', error)
      }
    }

    this.globalData.apiBase = this.resolveApiBase()
  },

  resolveApiBase() {
    const customDebugApiBase = wx.getStorageSync('debugApiBase')
    if (this.globalData.envVersion !== 'develop') {
      return this.globalData.apiBaseRelease
    }

    if (customDebugApiBase) {
      return customDebugApiBase
    }

    return this.globalData.platform === 'devtools'
      ? this.globalData.apiBaseDevelopDesktop
      : this.globalData.apiBaseDevelopDevice
  },

  getApiHeaders() {
    const headers = {}

    if (this.globalData.apiKey) {
      headers.Authorization = `Bearer ${this.globalData.apiKey}`
    }

    return headers
  },

  normalizeUserStats(stats) {
    const nextStats = stats || {}
    return {
      exportCount: Number(nextStats.exportCount) || 0,
      saveCount: Number(nextStats.saveCount) || 0,
      mattingCount: Number(nextStats.mattingCount) || 0
    }
  },

  getUserStats() {
    return this.normalizeUserStats(wx.getStorageSync('userStats'))
  },

  setUserStats(nextStats) {
    const normalizedStats = this.normalizeUserStats(nextStats)
    wx.setStorageSync('userStats', normalizedStats)
    return normalizedStats
  },

  bumpUserStats(partial) {
    const stats = this.getUserStats()
    const nextStats = {
      ...stats,
      ...Object.keys(partial).reduce((result, key) => {
        result[key] = (stats[key] || 0) + partial[key]
        return result
      }, {})
    }

    return this.setUserStats(nextStats)
  }
})
