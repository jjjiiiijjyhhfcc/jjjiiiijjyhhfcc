const {
  ID_PHOTO_PRESETS,
  BACKGROUND_OPTIONS,
  JPG_TARGET_KB_OPTIONS
} = require('../../config/idPhoto')

Page({
  data: {
    presetOptions: ID_PHOTO_PRESETS,
    backgroundOptions: BACKGROUND_OPTIONS,
    kbOptions: JPG_TARGET_KB_OPTIONS,
    jpgKbSummary: JPG_TARGET_KB_OPTIONS.map((item) => item.label).join(' / '),
    trustPoints: ['完全免费', '无水印', '可继续调整'],
    sceneTags: ['报名表', '简历投递', '考试报名', '证件补交'],
    shootingTips: ['正脸面对镜头', '光线均匀少阴影', '单人半身成功率更高'],
    featurePoints: [
      {
        icon: '/assets/icons/icon-upload.png',
        title: '上传一张正面照',
        desc: '支持相册与拍照，日常照片也能作为起点开始制作。'
      },
      {
        icon: '/assets/icons/icon-background.png',
        title: '换背景、改尺寸、控大小',
        desc: '红白蓝与透明底即时预览，常用规格和文件大小都能随手切换。'
      },
      {
        icon: '/assets/icons/icon-save.png',
        title: '导出即可使用',
        desc: '支持 JPG / PNG 导出，保存到相册后可直接用于报名、简历或提交。'
      }
    ],
    steps: [
      { title: '选择照片', desc: '建议使用正面、光线均匀的人像照片。' },
      { title: '调整到合适规格', desc: '切换背景、尺寸和文件大小，边调边看效果。' },
      { title: '保存并使用', desc: '导出到相册后，可直接提交或继续留作备用。' }
    ]
  },

  chooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const sourceImagePath = encodeURIComponent(res.tempFilePaths[0])
        wx.navigateTo({
          url: `/pages/edit/edit?sourceImagePath=${sourceImagePath}`
        })
      }
    })
  },

  openHistory() {
    wx.switchTab({
      url: '/pages/history/history'
    })
  },

  openSettings() {
    wx.switchTab({
      url: '/pages/mine/mine'
    })
  }
})
