"""
ANIMU — Static file server + Bangumi comment proxy.
Serves the web/ directory and proxies comment scraping from bangumi.tv.
Usage: python server.py [port]
"""
import http.server
import json
import re
import urllib.request
import urllib.parse
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


def scrape_comments(ep_id):
    """Fetch and parse comments from a bangumi episode page."""
    url = f'https://bangumi.tv/ep/{ep_id}'
    req = urllib.request.Request(url, headers={'User-Agent': 'ANIMU/1.0 (personal)'})

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            html = resp.read().decode('utf-8', errors='ignore')
    except Exception as e:
        return {'error': str(e), 'comments': []}

    comments = []

    # Each comment is in a div with class containing "row_reply"
    # Extract blocks: post ID, username, signature, content, timestamp
    pattern = re.compile(
        r'<div id="post_(\d+)"[^>]*class="[^"]*row_reply[^"]*"[^>]*>.*?'
        r'<strong><a href="/user/([^"]+)"[^>]*>([^<]+)</a></strong>'
        r'(?:\s*<span class="[^"]*sign[^"]*">([^<]*)</span>)?'
        r'.*?'
        r'<div class="reply_content">(.*?)</div>'
        r'.*?'
        r'<small[^>]*>(.*?)</small>',
        re.DOTALL
    )

    for m in pattern.finditer(html):
        post_id = m.group(1)
        user_slug = m.group(2)
        username = m.group(3).strip()
        signature = m.group(4).strip() if m.group(4) else ''
        content_raw = m.group(5)
        timestamp_raw = m.group(6).strip() if m.group(6) else ''

        # Clean content: remove HTML tags
        content = re.sub(r'<[^>]+>', '', content_raw).strip()
        if not content:
            continue

        # Clean timestamp: extract just the date/time portion
        # Format is usually "#N - YYYY-M-D HH:MM" or similar
        time_match = re.search(r'(\d{4}-\d{1,2}-\d{1,2}\s+\d{2}:\d{2})', timestamp_raw)
        timestamp = time_match.group(1) if time_match else timestamp_raw[:16]

        # Clean signature: remove HTML
        signature = re.sub(r'<[^>]+>', '', signature).strip()

        comments.append({
            'id': int(post_id),
            'username': username,
            'user_slug': user_slug,
            'signature': signature,
            'content': content,
            'date': timestamp,
            'url': f'https://bangumi.tv/ep/{ep_id}#post_{post_id}'
        })

    return {
        'ep_id': ep_id,
        'count': len(comments),
        'comments': comments
    }


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path.startswith('/api/comments/'):
            ep_id = parsed.path.split('/')[-1]
            try:
                ep_id = int(ep_id)
            except ValueError:
                self.send_json({'error': 'Invalid episode ID'}, 400)
                return

            print(f'[Scraping comments for ep/{ep_id}]')
            data = scrape_comments(ep_id)
            self.send_json(data)
            return

        # Serve static files
        super().do_GET()

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False, indent=2).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Length', len(body))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        if '/api/comments/' in str(args[0]):
            print(f'  {args[0]}')
        else:
            pass  # suppress static file logs


if __name__ == '__main__':
    print(f'ANIMU server running at http://localhost:{PORT}')
    httpd = http.server.HTTPServer(('', PORT), Handler)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down.')
        httpd.shutdown()
