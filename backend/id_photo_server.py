#!/usr/bin/env python3
import argparse
import cgi
import json
import os
import tempfile
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

from PIL import Image
from rembg import new_session, remove

try:
    import cv2
    import numpy as np
except Exception:
    cv2 = None
    np = None


ROOT_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT_DIR / "outputs"
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MATTING_MODEL = os.environ.get("ID_PHOTO_MATTING_MODEL", "u2net")
PUBLIC_BASE_URL = os.environ.get("ID_PHOTO_PUBLIC_BASE_URL", "").rstrip("/")
DEFAULT_HOST = os.environ.get("HOST", "0.0.0.0")
DEFAULT_PORT = int(os.environ.get("PORT", "61881"))

_rembg_session = None


def get_rembg_session():
    global _rembg_session
    if _rembg_session is None:
        _rembg_session = new_session(MATTING_MODEL)
    return _rembg_session


def json_response(handler, status, payload):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
    handler.end_headers()
    handler.wfile.write(body)


def make_box(left, top, right, bottom):
    return {
        "x": int(max(0, round(left))),
        "y": int(max(0, round(top))),
        "width": int(max(0, round(right - left))),
        "height": int(max(0, round(bottom - top))),
    }


def get_person_box(image):
    alpha = image.getchannel("A")
    bbox = alpha.point(lambda value: 255 if value > 10 else 0).getbbox()
    if not bbox:
        return None

    left, top, right, bottom = bbox
    return make_box(left, top, right, bottom)


def estimate_face_box(person_box):
    face_width = person_box["width"] * 0.42
    face_height = face_width * 1.08
    center_x = person_box["x"] + person_box["width"] / 2
    top = person_box["y"] + person_box["height"] * 0.08
    return make_box(
        center_x - face_width / 2,
        top,
        center_x + face_width / 2,
        top + face_height,
    )


def detect_face_box(source_image, person_box):
    if cv2 is None or np is None:
        return None

    rgb = np.array(source_image.convert("RGB"))
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    cascade_path = Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml"
    cascade = cv2.CascadeClassifier(str(cascade_path))
    faces = cascade.detectMultiScale(gray, scaleFactor=1.08, minNeighbors=5, minSize=(60, 60))

    if len(faces) == 0:
        return None

    px = person_box["x"]
    py = person_box["y"]
    pr = px + person_box["width"]
    pb = py + person_box["height"]

    candidates = []
    for x, y, width, height in faces:
        center_x = x + width / 2
        center_y = y + height / 2
        if px <= center_x <= pr and py <= center_y <= pb:
            candidates.append((x, y, width, height))

    if not candidates:
        candidates = list(faces)

    x, y, width, height = max(candidates, key=lambda item: item[2] * item[3])
    return make_box(x, y, x + width, y + height)


def matting_image(upload_bytes):
    request_id = uuid.uuid4().hex
    warnings = []

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as upload_file:
        upload_file.write(upload_bytes)
        upload_path = Path(upload_file.name)

    try:
        source_image = Image.open(upload_path).convert("RGBA")
        foreground_bytes = remove(upload_bytes, session=get_rembg_session())
    except Exception:
        upload_path.unlink(missing_ok=True)
        raise

    try:
        from io import BytesIO

        foreground_image = Image.open(BytesIO(foreground_bytes)).convert("RGBA")
        person_box = get_person_box(foreground_image)
        if not person_box:
            raise ValueError("未识别到可用的人像主体")

        face_box = detect_face_box(source_image, person_box)
        if not face_box:
            face_box = estimate_face_box(person_box)
            warnings.append("未检测到稳定人脸框，已根据人像主体估算初始位置。")

        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        output_name = f"{request_id}.png"
        output_path = OUTPUT_DIR / output_name
        foreground_image.save(output_path, "PNG")

        return {
            "requestId": request_id,
            "fileName": output_name,
            "personBox": person_box,
            "faceBox": face_box,
            "warnings": warnings,
        }
    finally:
        upload_path.unlink(missing_ok=True)


class IdPhotoHandler(BaseHTTPRequestHandler):
    server_version = "IdPhotoMatting/1.0"

    def log_message(self, fmt, *args):
        print("%s - - [%s] %s" % (self.address_string(), self.log_date_time_string(), fmt % args))

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path == "/healthz":
            json_response(self, HTTPStatus.OK, {"ok": True, "model": MATTING_MODEL})
            return

        prefix = "/v1/id-photo/foregrounds/"
        if path.startswith(prefix):
            self.serve_foreground(path[len(prefix):])
            return

        json_response(self, HTTPStatus.NOT_FOUND, {"message": "Not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        if path != "/v1/id-photo/matting":
            json_response(self, HTTPStatus.NOT_FOUND, {"message": "Not found"})
            return

        try:
            upload_bytes = self.read_upload_file()
            result = matting_image(upload_bytes)
            foreground_url = self.build_foreground_url(result["fileName"])
            json_response(
                self,
                HTTPStatus.OK,
                {
                    "foregroundPngUrl": foreground_url,
                    "personBox": result["personBox"],
                    "faceBox": result["faceBox"],
                    "requestId": result["requestId"],
                    "warnings": result["warnings"],
                },
            )
        except ValueError as error:
            json_response(self, HTTPStatus.BAD_REQUEST, {"message": str(error)})
        except Exception as error:
            json_response(self, HTTPStatus.INTERNAL_SERVER_ERROR, {"message": f"抠图处理失败：{error}"})

    def build_foreground_url(self, file_name):
        if PUBLIC_BASE_URL:
            return f"{PUBLIC_BASE_URL}/v1/id-photo/foregrounds/{file_name}"

        host = self.headers.get("Host", f"{self.server.server_address[0]}:{self.server.server_address[1]}")
        forwarded_proto = self.headers.get("X-Forwarded-Proto", "")
        scheme = "https" if forwarded_proto == "https" else "http"
        return f"{scheme}://{host}/v1/id-photo/foregrounds/{file_name}"

    def read_upload_file(self):
        content_length = int(self.headers.get("Content-Length", "0") or 0)
        if content_length <= 0:
            raise ValueError("缺少上传图片")

        if content_length > MAX_UPLOAD_BYTES:
            raise ValueError("图片过大，请上传 15MB 以内的照片")

        content_type = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in content_type:
            raise ValueError("请使用 multipart/form-data 上传图片")

        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={
                "REQUEST_METHOD": "POST",
                "CONTENT_TYPE": content_type,
                "CONTENT_LENGTH": str(content_length),
            },
        )

        field = form["file"] if "file" in form else None
        if field is None:
            for key in form.keys():
                candidate = form[key]
                if getattr(candidate, "filename", None):
                    field = candidate
                    break

        if field is None or not getattr(field, "file", None):
            raise ValueError("未找到上传文件字段 file")

        upload_bytes = field.file.read()
        if not upload_bytes:
            raise ValueError("上传图片为空")

        return upload_bytes

    def serve_foreground(self, file_name):
        safe_name = Path(file_name).name
        file_path = OUTPUT_DIR / safe_name
        if safe_name != file_name or not file_path.exists():
            json_response(self, HTTPStatus.NOT_FOUND, {"message": "Foreground not found"})
            return

        body = file_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description="Local ID photo matting service")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", default=DEFAULT_PORT, type=int)
    args = parser.parse_args()

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((args.host, args.port), IdPhotoHandler)
    print(f"ID photo matting service listening on http://{args.host}:{args.port}")
    print(f"Using rembg model: {MATTING_MODEL}")
    server.serve_forever()


if __name__ == "__main__":
    main()
