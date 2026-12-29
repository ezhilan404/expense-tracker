"""Walks through the app on an Android emulator and prints small screenshots into the log. Uses made-up data only."""
import base64, datetime, io, re, subprocess, sys, time
from reportlab.pdfgen import canvas
from PIL import Image

APP = 'com.weeklycash.tracker'
problems = []


def adb(*args, raw=False):
    out = subprocess.run(['adb', *args], capture_output=True, timeout=90).stdout
    return out if raw else out.decode(errors='replace')


def nodes():
    for _ in range(5):
        adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
        xml = adb('exec-out', 'cat', '/sdcard/ui.xml')
        found = re.findall(r'<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', xml)
        if found:
            return found
        time.sleep(1)
    return []


def find(label):
    seen = nodes()
    hits = [n for n in seen if label in (n[0], n[1])] or [n for n in seen if n[1].startswith(label + ',')]
    return hits[-1] if hits else None


def tap(label, wait=1.2):
    hit = find(label)
    if not hit:
        problems.append(f'could not find "{label}"')
        return
    x, y = (int(hit[2]) + int(hit[4])) // 2, (int(hit[3]) + int(hit[5])) // 2
    adb('shell', 'input', 'tap', str(x), str(y))
    time.sleep(wait)


def go(tab, sign):
    """Opens a tab and makes sure it's there: later steps mean nothing on the wrong screen."""
    for _ in range(3):
        tap(tab, 2)
        if find(sign):
            return
    problems.append(f'{tab} did not open')


def expect(label):
    if not find(label):
        problems.append(f'expected to see "{label}"')


def type_in(digits):
    for d in digits:
        tap(d, 0.2)


def shot(name):
    image = Image.open(io.BytesIO(adb('exec-out', 'screencap', '-p', raw=True))).convert('RGB')
    image.thumbnail((320, 720))
    out = io.BytesIO()
    image.save(out, 'JPEG', quality=75)
    data = base64.b64encode(out.getvalue()).decode()
    for i in range(0, len(data), 3000):
        print(f'SHOT {name} {data[i:i + 3000]}', flush=True)


def swipe(y1, y2, ms=250):
    w, h = map(int, re.findall(r'(\d+)x(\d+)', adb('shell', 'wm', 'size'))[-1])
    adb('shell', 'input', 'swipe', str(w // 2), str(int(h * y1)), str(w // 2), str(int(h * y2)), str(ms))


# A slow emulator's own apps can freeze, and their pop-ups would cover ours.
adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS')
adb('install', '-r', sys.argv[1])
adb('root'); time.sleep(4)
adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(12)
type_in('940'); tap('Next'); type_in('6240'); tap('Next'); tap('Finish', 3); tap('Allow', 2)
tap('Add a spend', 2); type_in('45'); tap('Save', 6)
notices = lambda: adb('shell', 'dumpsys', 'notification', '--noredact')
adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(2); adb('shell', 'am', 'kill', APP)
now = datetime.datetime.fromisoformat(adb('shell', 'date', '-u', '+%Y-%m-%dT%H:%M:%S').strip())
sunday = (now + datetime.timedelta(days=6 - now.weekday())).replace(hour=19, minute=59, second=0, tzinfo=datetime.timezone.utc)
adb('shell', 'settings', 'put', 'global', 'auto_time', '0')
def full(*a):
    r = subprocess.run(['adb', 'shell', *a], capture_output=True, text=True, timeout=60); return (r.stdout + r.stderr).strip()
def waited(what, tens):
    for i in range(tens):
        time.sleep(10)
        if 'You spent' in notices(): print('RESULT', what, 'arrived after', (i + 1) * 10, flush=True); return True
    print('RESULT', what, 'nothing', full('date'), full("dumpsys alarm | grep -iE 'nowRTC|nowELAPSED|mLastTrigger|mPendingBackground|Next wakeup|Next non-wakeup|Last wakeup|Num time change' | head"), flush=True)
print('A', full('cmd', 'alarm', 'set-time', str(int(sunday.timestamp() * 1000))), full('date'), flush=True)
if not waited('A', 15):
    print('B', full('date', '-u', sunday.strftime('%m%d%H%M%Y.%S')), full('date'), flush=True)
    if not waited('B', 15):
        print('C', full('cmd', 'alarm', 'set-timezone', 'Asia/Kolkata'), full('input keyevent WAKEUP'), full('date'), flush=True); waited('C', 9)
sys.exit(0)
