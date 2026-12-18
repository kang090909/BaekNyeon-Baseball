#!/usr/bin/env python3
"""백년야구: 단장의 시대 로컬 서버 (MacBook 테스트 + iPhone Wi-Fi 접속용)"""
import http.server
import os
import socket
import socketserver

PORT = 8899
DIR = os.path.dirname(os.path.abspath(__file__))


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    lan_ip = get_lan_ip()
    print("=" * 56)
    print("  ⚾ 백년야구: 단장의 시대 로컬 서버 실행 중")
    print("=" * 56)
    print(f"  💻 맥북 테스트 : http://localhost:{PORT}")
    print(f"  📱 아이폰 접속 : http://{lan_ip}:{PORT}")
    print("     (같은 Wi-Fi에서 Safari로 접속 후 '공유 → 홈 화면에 추가')")
    print("  종료하려면 Ctrl+C를 누르세요.")
    print("=" * 56)
    with socketserver.TCPServer(("0.0.0.0", PORT), QuietHandler) as httpd:
        httpd.serve_forever()
