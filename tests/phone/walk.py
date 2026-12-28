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
type_in('940'); tap('Next'); type_in('6240'); tap('Next'); tap('Finish', 3); shot('01b-permission'); tap('Allow', 2)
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
tap('Home'); tap('Settings'); tap('Edit categories'); shot('16-categories'); tap('Back'); swipe(0.8, 0.2); time.sleep(1); tap('Dark'); shot('18-settings-more')
swipe(0.3, 0.9); time.sleep(1); shot('17-settings-dark')

# A warning at 80%, shown while the app is open
tap('Back'); tap('Add a spend', 2); type_in('900'); tap('Save', 2); shot('19-warning')
notices = lambda: adb('shell', 'dumpsys', 'notification', '--noredact')
if 'Most of this week' not in notices(): problems.append('no 80% warning')

# Backup: the share menu opens, then the same file is restored after another spend
tap('Settings'); swipe(0.8, 0.4); time.sleep(1); tap('Back up now', 4); shot('20-share')
adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(2); shot('21-backed-up')
adb('root'); time.sleep(4)
adb('shell', f'cp /data/data/{APP}/cache/expense-backup-*.json /sdcard/Download/backup.json && chmod 666 /sdcard/Download/backup.json')
print('BACKUP', adb('shell', 'head', '-c', '300', '/sdcard/Download/backup.json'))
tap('Back'); tap('Add a spend', 2); type_in('77'); tap('Save', 2); expect('Cash left this week, ₹163')
tap('Settings'); swipe(0.8, 0.4); time.sleep(1); tap('Choose a backup file', 4); shot('22-picker')
if not find('backup.json'):
    tap('Show roots', 2); tap('Downloads', 3); shot('22b-picker')
tap('backup.json', 3); shot('23-restore'); tap('Replace and restore', 3); shot('24-restored')
tap('Back'); expect('Cash left this week, ₹240')

# App lock with a phone PIN
adb('shell', 'locksettings', 'set-pin', '1234')
tap('Settings'); swipe(0.9, 0.1); time.sleep(1); tap('App lock', 4); shot('25-lock-confirm')
adb('shell', 'input', 'text', '1234'); adb('shell', 'input', 'keyevent', 'ENTER'); time.sleep(3); shot('26-lock-on')
adb('shell', 'am', 'force-stop', APP); adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(9); shot('27-asks-pin')
# The first BACK only closes the keyboard
adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(1)
if not find('Unlock'): adb('shell', 'input', 'keyevent', 'BACK')
time.sleep(2); shot('28-locked'); expect('Locked')
tap('Unlock', 3); adb('shell', 'input', 'text', '1234'); adb('shell', 'input', 'keyevent', 'ENTER'); time.sleep(3); shot('29-unlocked'); expect('Cash left this week, ₹240')

# The icon among the phone's other apps
adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(2); shot('29b-phone-home'); swipe(0.9, 0.2); time.sleep(3); shot('29c-all-apps')

# Sunday evening arrives while the app is closed
adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(2); adb('shell', 'am', 'kill', APP)
sunday = adb('shell', "date -d @$(( $(date +%s) + (7 - $(date +%u)) * 86400 )) +%m%d2015%Y").strip()
adb('shell', 'settings', 'put', 'global', 'auto_time', '0'); print('CLOCK', adb('shell', 'date', sunday)); time.sleep(25)
print('ALARMS', adb('shell', f'dumpsys alarm | grep -A3 {APP} | head -30'))
adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(3); shot('30-sunday')
if 'You spent' not in notices(): problems.append('no Sunday summary')
adb('shell', 'cmd', 'statusbar', 'collapse')
print('PROBLEMS', problems)
print(adb('logcat', '-d', '-s', 'ReactNativeJS:*', 'AndroidRuntime:E', 'ExpoModules:W')[-3000:])
sys.exit(1 if problems else 0)
