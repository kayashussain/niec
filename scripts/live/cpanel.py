# The live server's files through the cPanel API token (CLAUDE.md, "Live server and cPanel access").
# Reads CPANEL_USERNAME and CPANEL_TOKEN from the environment; never prints them. Python 3, no packages.
#   python3 scripts/live/cpanel.py api2 <Module> <func> key=value ...   a cPanel API 2 call (prints its JSON)
#   python3 scripts/live/cpanel.py uapi <Module> <func> key=value ...   a UAPI call (prints its JSON)
#   python3 scripts/live/cpanel.py read <path under Production>          the live file's bytes on stdout (exit 3 if missing)
#   python3 scripts/live/cpanel.py size <path under Production>          the live file's size in bytes (exit 3 if missing)
#   python3 scripts/live/cpanel.py put <local file> <dir under home2/studentr> [name]   upload (overwrite)
import os, sys, json, html, urllib.request, urllib.parse, uuid

HOST = 'https://cpanel.studentrecruit360.com'
HOME = '/home2/studentr'
def auth():
    return {'Authorization': 'cpanel %s:%s' % (os.environ['CPANEL_USERNAME'], os.environ['CPANEL_TOKEN'])}
def get(url, timeout=900):
    return urllib.request.urlopen(urllib.request.Request(url, headers=auth()), timeout=timeout).read()
def api2(mod, fn, **args):
    q = {'cpanel_jsonapi_apiversion': '2', 'cpanel_jsonapi_module': mod, 'cpanel_jsonapi_func': fn, **args}
    return json.loads(get(HOST + '/json-api/cpanel?' + urllib.parse.urlencode(q)))
def uapi(mod, fn, **args):
    return json.loads(get('%s/execute/%s/%s?%s' % (HOST, mod, fn, urllib.parse.urlencode(args))))
def read(rel):
    """The live file's bytes, or None. Two cPanel readers exist and each fails on some files (10 Dec 2026): viewfile shows a
    picture as an <img> tag and its output is HTML-escaped; get_file_content slips a <meta charset> tag into some text files
    and gives nothing for large ones. Both are tried; only a reading whose length equals the file's size on the server counts."""
    d, f = os.path.split(HOME + '/Production/' + rel)
    real = size(rel)
    if real is None:
        return None
    tries = []
    try:
        v = api2('Fileman', 'viewfile', dir=d, file=f)
        x = ((v.get('cpanelresult') or {}).get('data') or [{}])[0]
        if x.get('contents') is not None:
            tries.append(html.unescape(x['contents']).encode())
    except Exception:
        pass
    try:
        r = uapi('Fileman', 'get_file_content', dir=d, file=f)
        c = (r.get('data') or {}).get('content')
        if c is not None:
            tries.append(c.encode())
    except Exception:
        pass
    for t in tries:
        if len(t) == real:
            return t
    return b'<unreadable: no reading matched the size on the server>' if real else b''
def size(rel):
    d, f = os.path.split(HOME + '/Production/' + rel)
    r = uapi('Fileman', 'list_files', dir=d)
    for x in r.get('data') or []:
        if x.get('file') == f:
            return int(x.get('size') or 0)
    return None
def put(local, folder, name=None):
    name = name or os.path.basename(local)
    b = uuid.uuid4().hex
    data = open(local, 'rb').read()
    body = b''.join([
        ('--%s\r\nContent-Disposition: form-data; name="dir"\r\n\r\n%s/%s\r\n' % (b, HOME, folder)).encode(),
        ('--%s\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\n1\r\n' % b).encode(),
        ('--%s\r\nContent-Disposition: form-data; name="file-1"; filename="%s"\r\nContent-Type: application/octet-stream\r\n\r\n' % (b, name)).encode(), data, b'\r\n',
        ('--%s--\r\n' % b).encode()])
    h = auth(); h['Content-Type'] = 'multipart/form-data; boundary=' + b
    r = json.loads(urllib.request.urlopen(urllib.request.Request(HOST + '/execute/Fileman/upload_files', data=body, headers=h), timeout=600).read())
    return r
if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'api2': print(json.dumps(api2(sys.argv[2], sys.argv[3], **dict(a.split('=', 1) for a in sys.argv[4:]))))
    elif cmd == 'uapi': print(json.dumps(uapi(sys.argv[2], sys.argv[3], **dict(a.split('=', 1) for a in sys.argv[4:]))))
    elif cmd == 'read':
        c = read(sys.argv[2])
        if c is None: sys.exit(3)
        sys.stdout.buffer.write(c)
    elif cmd == 'size':
        s = size(sys.argv[2])
        if s is None: sys.exit(3)
        print(s)
    elif cmd == 'put': print(json.dumps(put(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)))
    else: sys.exit('unknown command')
