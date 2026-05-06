const app = getApp()
const { readHistory, clearHistory } = require('../../utils/history')

function getVersionLabel() {
  let version = ''
  let envVersion = app.globalData.envVersion || 'release'

  if (wx.getAccountInfoSync) {
    try {
      const accountInfo = wx.getAccountInfoSync()
      version = accountInfo.miniProgram.version || ''
      envVersion = accountInfo.miniProgram.envVersion || envVersion
    } catch (error) {
      console.warn('读取版本信息失败', error)
    }
  }

  if (version) {
    return version
  }

  return envVersion === 'develop' ? '开发版' : '正式版'
}

Page({
  data: {
    exportCount: 0,
    saveCount: 0,
    mattingCount: 0,
    historyCount: 0,
    albumPermissionLabel: '未确认',
    versionLabel: '',
    freeModeLabel: '无水印',
    productStatusLabel: '可直接使用'
  },

  onShow() {
    this.loadPageData()
  },

  loadPageData() {
    const stats = app.getUserStats()
    const history = readHistory()

    this.setData({
      exportCount: stats.exportCount || 0,
      saveCount: stats.saveCount || 0,
      mattingCount: stats.mattingCount || 0,
      historyCount: history.length,
      versionLabel: getVersionLabel()
    })

    this.loadAlbumPermission()
  },

  loadAlbumPermission() {
    wx.getSetting({
      success: (res) => {
        const value = res.authSetting['scope.writePhotosAlbum']
        this.setData({
          albumPermissionLabel: value === true ? '已允许' : (value === false ? '已关闭' : '未确认')
        })
      },
      fail: () => {
        this.setData({ albumPermissionLabel: '未确认' })
      }
    })
  },

  openAlbumSettings() {
    wx.openSetting({
      success: () => {
        this.loadAlbumPermission()
      }
    })
  },

  clearLocalHistory() {
    if (!this.data.historyCount) {
      wx.showToast({
        title: '暂无历史记录',
        icon: 'none'
      })
      return
    }

    wx.showModal({
      title: '清空历史记录',
      content: '历史缩略图和结果入口会从当前设备移除，确定继续吗？',
      success: ({ confirm }) => {
        if (!confirm) {
          return
        }

        clearHistory()
        this.setData({ historyCount: 0 })
        wx.showToast({
          title: '已清空',
          icon: 'success'
        })
      }
    })
  }
})
