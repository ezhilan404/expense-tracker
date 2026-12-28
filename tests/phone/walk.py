"""Walks through the app on an Android emulator and prints small screenshots into the log. Uses made-up data only."""
import base64, io, re, subprocess, sys, time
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
    hits = [n for n in nodes() if label in (n[0], n[1])]
    return hits[-1] if hits else None


def tap(label, wait=1.2):
    hit = find(label)
    if not hit:
        problems.append(f'could not find "{label}"')
        return
    x, y = (int(hit[2]) + int(hit[4])) // 2, (int(hit[3]) + int(hit[5])) // 2
    adb('shell', 'input', 'tap', str(x), str(y))
    time.sleep(wait)


def expect(label):
    if not find(label):
        problems.append(f'expected to see "{label}"')


def type_in(digits):
    for d in digits:
        tap(d, 0.2)


def shot(name):
    image = Image.open(io.BytesIO(adb('exec-out', 'screencap', '-p', raw=True))).convert('RGB')
    image.thumbnail((340, 800))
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
adb('logcat', '-c')
adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12)
shot('01-start')
type_in('940'); tap('Next'); type_in('6240'); tap('Next'); tap('Finish', 3)
shot('02-home')
swipe(0.3, 0.5); time.sleep(0.12); shot('03-swiping'); time.sleep(1.5); shot('04-swiped')
tap('Accounts'); tap('Home'); shot('05-home-reset'); expect('Cash left this week, ₹1,500'); swipe(0.3, 0.5); time.sleep(1.5); expect('ICICI, ₹6,240')
tap('Accounts')
tap('Add an account'); shot('06-add-account'); tap('IDFC FIRST'); type_in('2000'); tap('Add account', 2)
tap('Withdraw cash'); tap('₹1,000'); shot('07-withdraw'); tap('Record withdrawal', 2)
for amount in ('45', '120', '60', '30', '25', '80'):
    tap('Add a spend', 2); type_in(amount)
    if amount == '45': shot('08-spend')
    tap('Save', 2)
tap('Home'); time.sleep(5); shot('09-home-full'); expect('Cash left this week, ₹1,140')
swipe(0.3, 0.5); time.sleep(1.5); shot('10-home-swiped')
swipe(0.35, 0.15); time.sleep(1.5); shot('11-home-scrolled')
swipe(0.4, 0.8); time.sleep(1.5); shot('12-home-back')
tap('Insights'); shot('13-week'); tap('Month'); shot('14-month')
tap('History'); shot('15-history')
tap('Home'); tap('Settings'); shot('16-settings'); tap('Edit categories'); shot('17-categories')
tap('Back'); tap('Dark'); tap('Back'); shot('18-home-dark')
swipe(0.3, 0.55, 1500); shot('19-dark-swiped'); tap('Insights'); shot('20-insights-dark')
adb('shell', 'am', 'force-stop', APP); adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(8); shot('21-reopened'); expect('Cash left this week, ₹1,140')
print('PROBLEMS', problems)
print(adb('logcat', '-d', '-s', 'ReactNativeJS:*', 'AndroidRuntime:E')[-3000:])
sys.exit(1 if problems else 0)
