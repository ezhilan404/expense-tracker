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
adb('logcat', '-c')
adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12)
shot('01-start')
type_in('940'); tap('Next'); type_in('6240'); tap('Next'); tap('Finish', 3); shot('01b-permission'); tap('Allow', 2)
shot('02-home')
swipe(0.3, 0.5); time.sleep(0.12); shot('03-swiping'); time.sleep(1.5); shot('04-swiped')
tap('Accounts'); tap('Home'); shot('05-home-reset'); expect('Spent this week, ₹0'); swipe(0.3, 0.5); time.sleep(1.5); expect('Wallet cash, ₹940')
tap('Accounts')
tap('Add an account'); shot('06-add-account'); tap('IDFC FIRST'); type_in('2000'); tap('Add account', 2)
tap('Withdraw cash'); tap('₹1,000'); shot('07-withdraw'); tap('Record withdrawal', 2)
for amount in ('45', '120', '60', '30', '25', '80'):
    tap('Add a spend', 2); type_in(amount)
    if amount == '45': shot('08-spend')
    tap('Save', 2)
tap('Home'); time.sleep(5); shot('09-home-full'); expect('Spent this week, ₹360')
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
if 'this week’s limit is spent' not in notices(): problems.append('no 80% warning')

# Bills: one fixed, paid from Home, and one that changes, left unpaid
tomorrow = datetime.datetime.now(datetime.timezone.utc).date() + datetime.timedelta(days=1)
def add_bill(amount, name, changes=False):
    tap('Add a bill', 3); adb('shell', 'input', 'text', amount); tap('Bill name'); adb('shell', 'input', 'text', name); shot(f'31-add-{name}')
    adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(1)
    tap('Next due: Today. Change it', 2)
    if not changes: shot('32-calendar')
    if tomorrow.day == 1: tap('Later month')
    tap(f'{tomorrow:%a} {tomorrow.day} {tomorrow:%b}', 2)
    if changes: tap('Amount changes')
    tap('Save bill', 3)
tap('Accounts', 2); shot('30-accounts'); tap('Bills and subscriptions', 2)
add_bill('4000', 'Rent'); add_bill('400', 'Power', True); shot('33-bills')
tap('Back'); tap('Home', 6); shot('34-home-due')
tap('Mark Rent as paid', 2); shot('35-paid'); time.sleep(5)
if find('Mark Rent as paid'): problems.append('Rent still due')
tap('Mark Power as paid', 2); shot('36-ask-amount'); tap('Close')
tap('Accounts', 2); expect('₹1,240'); tap('Bills and subscriptions', 2); shot('37-bills-after'); tap('Back')
tap('Add a spend', 2); type_in('60'); tap('UPI'); tap('Save', 2)  # everyday food by UPI counts too
# A forgotten cash spend from last week: kept in History, but this week and the wallet stay the same
old = tomorrow - datetime.timedelta(days=8)
tap('Add a spend', 2); type_in('50'); tap('Cash'); tap('Date: Today. Change it', 2); shot('37b-pick-date')
if old.month != (tomorrow - datetime.timedelta(days=1)).month: tap('Earlier month')
tap(f'{old:%a} {old.day} {old:%b}', 2); shot('37c-date-picked'); tap('Save', 2)
tap('Home', 5); expect('Spent this week, ₹1,320'); tap('Accounts', 2); expect('₹680')
tap('History', 2); shot('37d-history'); swipe(0.8, 0.3); time.sleep(1.5); swipe(0.8, 0.3); time.sleep(1.5); expect(f'{old:%a} {old.day} {old:%b}')
tap('Insights', 2); tap('Week'); shot('38-week'); tap('Month'); shot('38b-month'); tap('Home')

# A statement, laid out like a real one but with made-up payments. It's locked with a password.
today = tomorrow - datetime.timedelta(days=1)
def make_statement(path, start, lines, password):
    c = canvas.Canvas(path, pagesize=(595, 842), encrypt=password)
    c.setFont('Helvetica', 8)
    for x, text in ((60, 'Transaction Date'), (190, 'Transaction Remarks')): c.drawString(x, 750, text)
    for x, text in ((453, 'Withdrawal'), (519, 'Deposit'), (571, 'Balance')): c.drawRightString(x, 750, text)
    balance = start
    for i, (name, about, change) in enumerate(lines):
        y = 720 - i * 40
        balance += change
        c.drawString(35, y, str(i + 1)); c.drawString(60, y, f'{today:%d.%m.%Y}')
        c.drawString(190, y + 5, name); c.drawString(190, y - 4.6, about); c.drawString(190, y - 14.2, 'BANK/123456789012/HDFabc')
        c.drawRightString(453 if change < 0 else 519, y, f'{abs(change):,.2f}'); c.drawRightString(571, y, f'{balance:.2f}')
    c.save()
# The first three were typed in earlier, so they must not be added again
make_statement('/tmp/january.pdf', 6240, [
    ('Cash', 'NFS/CASH WDL/ATM11', -1000), ('LANDLORD', 'UPI/LANDLORD/XX33@ybl/UPI/SOME', -4000), ('CITY CAFE', 'UPI/CITY CAFE/XX22@ybl/UPI/SOME', -60),
    ('CORNER STO', 'UPI/CORNER STO/XX11@ybl/UPI/SOME', -90),
    ('Asha K', 'UPI/Asha K/XXasha@okaxis/UPI/SOME', 290), ('Cash', 'NFS/CASH WDL/ATM12', -500), ('CORNER STO', 'UPI/CORNER STO/XX11@ybl/UPI/SOME', -110)], 'made1234')
adb('push', '/tmp/january.pdf', '/sdcard/Download/january.pdf')
adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Download/january.pdf')
def choose_statement():
    tap('Choose statement', 5); shot('60-picker')
    if not find('january.pdf'): tap('Show roots', 2); tap('Downloads', 3); shot('60b-picker')
    tap('january.pdf', 5); shot('61-locked'); adb('shell', 'input', 'text', 'made1234'); time.sleep(1); tap('Open statement', 6)
go('Accounts', 'Total money'); swipe(0.8, 0.3); time.sleep(1); shot('59-accounts-end'); tap('Import a statement', 2); tap('ICICI'); shot('59b-import')
choose_statement(); shot('62-review'); expect('1 ready, 3 need you')
tap('Corner Sto', 2); shot('63-choice'); tap('Groceries'); shot('63b-chosen'); tap('Done', 2)
expect('3 ready, 1 need you'); shot('64-remembered')
tap('Asha K', 2); tap('Paid me back'); tap('Food'); shot('65-paid-back'); tap('Done', 2)
expect('4 ready, 0 need you'); adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(1.5); shot('66-leaving'); tap('Keep going')
tap('Add 4 to Wallet', 4); shot('67-finished'); expect('Matches your statement'); tap('Go to History', 3); shot('68-history'); expect('Asha K paid you back')
go('Accounts', 'Add an account'); swipe(0.8, 0.3); time.sleep(1); tap('Import a statement', 2); tap('ICICI'); choose_statement(); shot('69-again'); expect('Nothing new to add'); tap('Done', 2)
tap('Home', 3); expect('Spent this week, ₹1,230')

# The widget: placed from Settings, swiped, and its + used
tap('Settings'); swipe(0.9, 0.1); time.sleep(1); shot('40-settings-end'); tap('Add the widget', 4); shot('41-pin')
for label in ('Add to home screen', 'Add automatically', 'ADD AUTOMATICALLY', 'Add'):
    if find(label):
        tap(label, 4); break
adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(4); shot('42-widget')
card = find('Spent this week')
if card:
    x, y = int(card[2]) + 40, int(card[3]) + 60
    adb('shell', 'input', 'swipe', str(x), str(y), str(x), str(y + 420), '250'); time.sleep(3); shot('43-widget-swiped')
    adb('shell', 'input', 'swipe', str(x), str(y), str(x), str(y - 420), '250'); time.sleep(3); shot('44-widget-back')
else: problems.append('no widget on the home screen')
tap('Add a spend', 5); shot('45-quick-add'); expect('Add a note')
adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(2)
adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(4); shot('46-back-in-app')
if find('Settings') is None: tap('Home')
if find('Settings') is None: tap('Back')

# Backup: the share menu opens, then the same file is restored after another spend
tap('Settings'); swipe(0.8, 0.4); time.sleep(1); tap('Back up now', 4); shot('20-share')
adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(2); shot('21-backed-up')
adb('root'); time.sleep(4)
adb('shell', f'cp /data/data/{APP}/cache/expense-backup-*.json /sdcard/Download/backup.json && chmod 666 /sdcard/Download/backup.json')
print('BACKUP', adb('shell', 'head', '-c', '300', '/sdcard/Download/backup.json'))
tap('Back'); tap('Add a spend', 2); type_in('77'); tap('Save', 2); expect('Spent this week, ₹1,307')
tap('Settings'); swipe(0.8, 0.4); time.sleep(1); tap('Choose a backup file', 4); shot('22-picker')
if not find('backup.json'):
    tap('Show roots', 2); tap('Downloads', 3); shot('22b-picker')
tap('backup.json', 3); shot('23-restore'); tap('Replace and restore', 3); shot('24-restored')
tap('Back'); expect('Spent this week, ₹1,230')

# App lock with a phone PIN
adb('shell', 'locksettings', 'set-pin', '1234')
tap('Settings'); swipe(0.9, 0.1); time.sleep(1); tap('App lock', 4); shot('25-lock-confirm')
adb('shell', 'input', 'text', '1234'); adb('shell', 'input', 'keyevent', 'ENTER'); time.sleep(3); shot('26-lock-on')
adb('shell', 'am', 'force-stop', APP); adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(9); shot('27-asks-pin')
# The first BACK only closes the keyboard
adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(1)
if not find('Unlock'): adb('shell', 'input', 'keyevent', 'BACK')
time.sleep(2); shot('28-locked'); expect('Locked')
tap('Unlock', 3); adb('shell', 'input', 'text', '1234'); adb('shell', 'input', 'keyevent', 'ENTER'); time.sleep(3); shot('29-unlocked'); expect('Spent this week, ₹1,230')

# The icon among the phone's other apps
adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(2); shot('29b-phone-home'); swipe(0.9, 0.2); time.sleep(3); shot('29c-all-apps')

# Sunday evening arrives while the app is closed
adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(2); adb('shell', 'am', 'kill', APP)
# The clock is set through Android's alarm service, a minute before the reminder, so it arrives as it would on a phone
now = datetime.datetime.fromisoformat(adb('shell', 'date', '-u', '+%Y-%m-%dT%H:%M:%S').strip())
sunday = (now + datetime.timedelta(days=6 - now.weekday())).replace(hour=19, minute=59, second=0, tzinfo=datetime.timezone.utc)
millis = str(int(sunday.timestamp() * 1000))
adb('shell', 'settings', 'put', 'global', 'auto_time', '0'); print('CLOCK', adb('shell', 'cmd', 'alarm', 'set-time', millis), adb('shell', 'date'))
for _ in range(18):
    time.sleep(10)
    if 'Power is due' in notices() and 'You spent' in notices(): break
print('ALARMS', adb('shell', f'dumpsys alarm | grep -A3 {APP} | head -30'))
adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(3); shot('30-sunday')
if 'Power is due' not in notices(): problems.append('no bill reminder')
if 'You spent' not in notices(): problems.append('no Sunday summary')
adb('shell', 'cmd', 'statusbar', 'collapse'); time.sleep(1); adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(3)
w, h = map(int, re.findall(r'(\d+)x(\d+)', adb('shell', 'wm', 'size'))[-1])
if not find('Spent this week'): adb('shell', 'input', 'swipe', str(int(w * .9)), str(h // 2), str(int(w * .1)), str(h // 2), '200'); time.sleep(3)
card = find('Spent this week')
if card:
    x, y = int(card[2]) + 40, int(card[3]) + 60
    adb('shell', 'input', 'swipe', str(x), str(y), str(x), str(y + 420), '250'); time.sleep(3)
shot('50-widget-new-month'); expect('January'); expect('₹0')
print('PROBLEMS', problems)
print(adb('logcat', '-d', '-s', 'ReactNativeJS:*', 'AndroidRuntime:E', 'ExpoModules:W', 'AppWidgetHostView:W', 'RemoteViews:W')[-3000:])
sys.exit(1 if problems else 0)
