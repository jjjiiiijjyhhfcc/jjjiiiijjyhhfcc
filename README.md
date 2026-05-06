# 证件照优化工具

面向普通用户的微信小程序：上传一张正面照，自动抠图后完成换背景、改尺寸、调文件大小，并导出为可提交的证件照。

## 当前产品能力

- 证件照主流程：首页上传 -> 编辑 -> 导出 -> 历史记录
- 常用规格：小一寸 / 一寸 / 二寸 / 大二寸
- 自定义规格：支持按像素输入宽高
- 背景颜色：红 / 白 / 蓝 / 透明
- 导出格式：JPG / PNG
- JPG 文件大小控制：20KB / 50KB / 100KB / 200KB / 300KB / 500KB / 800KB
- 历史记录：支持再次查看与继续调整

## 项目结构

```text
miniapp/   微信小程序前端
backend/   证件照抠图服务（Python + rembg）
```

## 本地开发

### 1. 启动后端

```bash
python3 -m pip install --user -r backend/requirements.txt
python3 backend/id_photo_server.py --host 0.0.0.0 --port 61881
```

### 2. 打开小程序

- 用微信开发者工具导入项目根目录
- 当前项目根目录已配置 `miniprogramRoot: miniapp/`
- 开发环境默认：
  - 开发者工具走 `http://127.0.0.1:61881/v1`
  - 真机调试走你电脑的局域网地址

## 微信云托管

本项目已经整理成适合微信云托管 `自定义部署` 的结构。

### 推荐方式

- 云托管类型：`自定义部署`
- 服务类型：`Web 服务`
- 构建方式：使用仓库根目录的 `Dockerfile`

### 容器入口

容器启动命令已经写在根目录 `Dockerfile` 中，服务会自动读取：

- `PORT`
- `HOST`
- `ID_PHOTO_PUBLIC_BASE_URL`
- `ID_PHOTO_MATTING_MODEL`

其中：

- `PORT` 由云托管注入
- `ID_PHOTO_PUBLIC_BASE_URL` 建议填写你绑定好的正式 HTTPS 域名，例如 `https://id-photo-api.example.com`

### 小程序正式接口地址

发布前请把 `miniapp/app.js` 里的：

```js
apiBaseRelease: 'https://replace-with-your-wechat-cloud-host.example.com/v1'
```

替换成你的正式 HTTPS 域名。

### 微信小程序后台合法域名

至少配置这 3 项：

- `request 合法域名`
- `uploadFile 合法域名`
- `downloadFile 合法域名`

值都填写同一个正式 HTTPS 域名，例如：

```text
https://id-photo-api.example.com
```

注意：

- 只填域名，不带 `/v1`
- 必须是 HTTPS

## GitHub 上传

这个目录目前已经整理成适合直接上传到 GitHub 的结构。  
如果你创建一个空仓库后，把远程地址给我，我可以继续帮你完成初始化、提交和推送。
