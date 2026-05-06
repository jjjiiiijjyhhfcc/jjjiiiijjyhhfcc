# 证件照抠图服务

这是给微信小程序使用的证件照抠图后端。

## 技术栈

- Python
- rembg
- onnxruntime
- opencv-python-headless

## 本地启动

```bash
python3 -m pip install --user -r backend/requirements.txt
python3 backend/id_photo_server.py --host 0.0.0.0 --port 61881
```

健康检查：

```bash
curl http://127.0.0.1:61881/healthz
```

## 接口

### `POST /v1/id-photo/matting`

表单字段：

- `file`: 原始人像图片

返回：

```json
{
  "foregroundPngUrl": "https://your-domain.example.com/v1/id-photo/foregrounds/<requestId>.png",
  "personBox": { "x": 0, "y": 0, "width": 0, "height": 0 },
  "faceBox": { "x": 0, "y": 0, "width": 0, "height": 0 },
  "requestId": "<requestId>",
  "warnings": []
}
```

## 微信云托管部署

项目根目录已经提供 `Dockerfile`，推荐在微信云托管里选择：

- `自定义部署`
- `Web 服务`
- 使用仓库根目录构建

### 运行时环境变量

- `PORT`
  - 由云托管自动注入
- `HOST`
  - 默认 `0.0.0.0`
- `ID_PHOTO_PUBLIC_BASE_URL`
  - 填你绑定好的正式 HTTPS 域名
  - 例如 `https://id-photo-api.example.com`
- `ID_PHOTO_MATTING_MODEL`
  - 默认 `u2net`
  - 如需人像模型可改为 `u2net_human_seg`

### 为什么要配置 `ID_PHOTO_PUBLIC_BASE_URL`

接口在返回 `foregroundPngUrl` 时，需要给前端一个公网可访问的 HTTPS 地址。  
如果不填，服务会按当前请求头自动拼接；正式环境建议显式配置，避免生成错误的资源地址。

## 输出目录

- `backend/outputs/`

仅用于运行时保存生成的透明前景图，不建议提交到仓库。
