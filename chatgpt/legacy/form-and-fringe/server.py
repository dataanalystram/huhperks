from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import html, ipaddress, os, re, secrets, sqlite3, subprocess, sys, time, threading
import wallet_google as wallet
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from contextlib import closing
BASE=Path(__file__).parent
ORIGIN=os.environ.get('DEMO_ORIGIN','http://127.0.0.1:8765').rstrip('/')
PORT=int(os.environ.get('PORT','8765'))
TOKEN=secrets.token_urlsafe(24)
SYNC_LOCK=threading.Lock()
CLAIM_TTL=300
CODE=r'[A-Za-z0-9_-]{16}'
def random(): return secrets.token_urlsafe(12)
def esc(v): return html.escape(str(v),quote=True)
def db():
    c=sqlite3.connect(os.environ.get('DEMO_DB',str(BASE/'demo.sqlite3')),timeout=10)
    c.execute('PRAGMA foreign_keys=ON')
    return c
with closing(db()) as c, c:
    c.executescript('CREATE TABLE IF NOT EXISTS member(id TEXT PRIMARY KEY, stamps INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS visit(checkout TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES member(id), reveal TEXT UNIQUE NOT NULL, stamp INTEGER NOT NULL);')
with closing(db()) as c,c:
    c.execute('CREATE TABLE IF NOT EXISTS claim(checkout TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES member(id), code TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, stamp INTEGER)')
def shell(title,body):
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+' · Form & Fringe</title><link rel="stylesheet" href="/style"><body><main><header><a href="/">FORM <i>&amp;</i> FRINGE</a><span>STUDIO LOYALTY / DEMO</span></header>'+body+'<footer>FORM &amp; FRINGE · FICTIONAL SALON · NO REAL PAYMENTS</footer></main><script src="/ui" defer></script></body></html>'
def box(k,title,copy):
    return '<p class="eyebrow">'+k+'</p><h1>'+title+'</h1><p class="intro">'+copy+'</p>'
def qr(path,label):
    return '<img class="qr" src="/qr'+esc(path)+'" alt="'+esc(label)+'" width="184" height="184">'
class App(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def reply(self,code,content,kind='text/html; charset=utf-8',loc=None):
        data=content.encode() if isinstance(content,str) else content
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        if loc: self.send_header('Location',loc)
        self.end_headers(); self.wfile.write(data)
    def page(self,body,status=200): self.reply(status,shell('Studio card',body))
    def error(self,status,message): self.page(box('DEMO',esc(message),'<a href="/">Back to Studio</a>'),status)
    def local(self):
        return ipaddress.ip_address(self.client_address[0]).is_loopback and self.headers.get('Host','').lower() in (f'127.0.0.1:{PORT}',f'localhost:{PORT}')
    def do_GET(self):
        p=urlsplit(self.path).path
        if p in ('/style','/ui'):
            return self.reply(200,(BASE/('style.css' if p=='/style' else 'ui.js')).read_bytes(),'text/css' if p=='/style' else 'text/javascript')
        if p=='/':
            if not self.local(): return self.reply(303,'',loc='/join')
            return self.page(box('01 / THE COUNTER','Good hair.<br>Worth coming back for.','A small loyalty club for people who like a good cut.')+'<section class="grid"><article><h2>Join on your phone</h2>'+qr('/join','Scan to join')+'<a href="'+esc(ORIGIN)+'/join">Open phone link ↗</a></article><article><h2>Staff checkout</h2><p>Open the counter to enter the code shown on the customer’s phone, then confirm the paid visit.</p><a class="button" href="/staff">Open staff checkout</a></article></section>')
        if p=='/join':
            return self.page(box('01 / JOIN THE STUDIO','Good hair.<br>Good company.','Nine paid cuts. Your next standard haircut is on us.')+'<form method="post" action="/join"><button>Create my demo card</button></form><p class="small">Browser preview only. Nothing is added to Google Wallet.</p>')
        match=re.fullmatch('/card/('+CODE+')',p)
        if match:
            mid=match[1]
            with closing(db()) as c: row=c.execute('SELECT stamps FROM member WHERE id=?',(mid,)).fetchone()
            if not row: return self.error(404,'Card not found')
            n=row[0]
            dots=''.join('<span class="'+('filled' if i<=n else '')+'">'+('✓' if i<=n else str(i))+'</span>' for i in range(1,10))
            wallet_button='<form method="post" action="/wallet/'+mid+'"><button>Save to Google Wallet</button></form><p class="small">Google Wallet test account required.</p>' if wallet.configured() else ''
            return self.page(box('02 / MEMBER CARD','The Studio Card','Show this card at the counter after a paid cut.')+'<article class="card"><small>FORM &amp; FRINGE / LOYALTY</small><h2>'+str(n)+' of 9 stamps</h2><div class="dots">'+dots+'</div><p>'+('Your next standard haircut is free.' if n>=9 else 'A free standard cut unlocks at nine stamps.')+'</p></article><article>'+qr('/card/'+mid,'Member card identifier')+'<p>Member code: <code>'+mid+'</code></p><a href="/card/'+mid+'">Refresh stamp balance</a></article>'+wallet_button)
        match=re.fullmatch('/claim/('+CODE+')',p)
        if match:
            with closing(db()) as c: row=c.execute('SELECT expires,stamp FROM claim WHERE code=?',(match[1],)).fetchone()
            if not row: return self.error(404,'Checkout not found')
            if row[1] is not None: return self.reply(303,'',loc='/reveal/'+match[1])
            if row[0]<int(time.time()): return self.error(410,'Checkout QR expired. Ask the salon for a new one.')
            return self.page(box('03 / PAID CHECKOUT','Claim your stamp.','This checkout can add one stamp to the card selected by the salon.')+'<form method="post" action="'+p+'"><button>Claim my stamp</button></form>')
        if p=='/staff':
            if not self.local(): return self.error(403,'Staff checkout is available on this Mac only')
            return self.page(box('02 / STAFF CHECKOUT','Confirm a paid cut.','Paste the customer’s card link or member code. The customer QR is identification, not proof of purchase.')+'<article><form method="post" action="/staff"><input type="hidden" name="token" value="'+TOKEN+'"><input type="hidden" name="checkout" value="'+random()+'"><label for="member">Customer code or card link</label><input id="member" name="member" required autocomplete="off" placeholder="Paste code or link"><button>Confirm paid demo visit</button></form></article>')
        match=re.fullmatch('/reveal/('+CODE+')',p)
        if match:
            with closing(db()) as c: row=c.execute('SELECT member,stamp FROM visit WHERE reveal=?',(match[1],)).fetchone()
            if not row: return self.error(404,'Reveal not found')
            mid,n=row
            prize='Your next standard cut is free!' if n==9 else 'Stamp '+str(n)+' of 9'
            sync_action='<form method="post" action="/claim/'+match[1]+'"><button>Sync stamp to Google Wallet</button></form>' if wallet.configured() and 'sync=retry' in urlsplit(self.path).query else ''
            return self.page(box('03 / PAID VISIT CONFIRMED','A little something.','Scratch the foil to reveal what you earned.')+'<article class="scratch"><div class="prize"><small>FORM &amp; FRINGE / REWARD</small><h2>'+prize+'</h2></div><canvas aria-hidden="true"></canvas></article><button type="button" id="skip">Reveal without scratching</button> <a class="back" href="/card/'+mid+'">Back to my card</a>'+sync_action)
        if p=='/qr/join' or re.fullmatch('/qr/(card|reveal|claim)/'+CODE,p):
            result=subprocess.run(['/opt/homebrew/bin/qrencode','-t','PNG','-o','-','-s','6','-m','4',ORIGIN+p[3:]],capture_output=True,timeout=4)
            if result.returncode: return self.error(500,'QR generation failed')
            return self.reply(200,result.stdout,'image/png')
        return self.error(404,'Page not found')
    def do_POST(self):
        p=urlsplit(self.path).path
        try: count=int(self.headers.get('Content-Length','0'))
        except ValueError: return self.error(400,'Invalid request')
        if not 0<=count<=2048: return self.error(400,'Invalid request size')
        data=parse_qs(self.rfile.read(count).decode('utf-8','replace'),max_num_fields=12)
        def field(k): return data.get(k,[''])[0]
        if p=='/join':
            mid=random()
            with closing(db()) as c,c: c.execute('INSERT INTO member(id) VALUES (?)',(mid,))
            return self.reply(303,'',loc='/card/'+mid)
        match=re.fullmatch('/wallet/('+CODE+')',p)
        if match and wallet.configured():
            mid=match[1]
            with closing(db()) as c: row=c.execute('SELECT stamps FROM member WHERE id=?',(mid,)).fetchone()
            if not row: return self.error(404,'Card not found')
            try:
                with SYNC_LOCK:
                    invite=os.environ.get('WALLET_INVITE_URL') or None
                    link=wallet.issue(mid,row[0],invite)
            except Exception:
                return self.error(502,'Google Wallet could not prepare the test card')
            # Use a normal link so the external save action is explicit.
            return self.page(box('GOOGLE WALLET TEST','Your card is ready.','Save it using the test Google account on your phone.')+'<a class="button" rel="noreferrer" href="'+esc(link)+'">Save test pass in Google Wallet</a>')
        match=re.fullmatch('/claim/('+CODE+')',p)
        if match:
            rid=match[1]
            with closing(db()) as c,c:
                c.execute('BEGIN IMMEDIATE')
                row=c.execute('SELECT checkout,member,expires,stamp FROM claim WHERE code=?',(rid,)).fetchone()
                if not row: return self.error(404,'Checkout not found')
                chk,mid,expires,n=row
                if n is None:
                    if expires<int(time.time()): return self.error(410,'Checkout QR expired. Ask the salon for a new one.')
                    balance=c.execute('SELECT stamps FROM member WHERE id=?',(mid,)).fetchone()[0]
                    if balance>=9: return self.error(409,'Reward already unlocked; this demo does not redeem it')
                    n=balance+1
                    c.execute('UPDATE member SET stamps=? WHERE id=?',(n,mid))
                    c.execute('UPDATE claim SET stamp=? WHERE code=?',(n,rid))
                    c.execute('INSERT INTO visit VALUES (?,?,?,?)',(chk,mid,rid,n))
            retry=''
            if wallet.configured():
                try:
                    with SYNC_LOCK:
                        with closing(db()) as c: latest=c.execute('SELECT stamps FROM member WHERE id=?',(mid,)).fetchone()[0]
                        wallet.sync(mid,latest)
                except Exception:
                    retry='?sync=retry'
            return self.reply(303,'',loc='/reveal/'+rid+retry)
        if p!='/staff': return self.error(404,'Page not found')
        if not self.local() or not secrets.compare_digest(field('token'),TOKEN): return self.error(403,'Staff approval required')
        chk=field('checkout')
        v=field('member').strip()
        match=re.fullmatch(r'(?:https?://[^/]+/card/)?('+CODE+r')',v)
        if not match or not re.fullmatch(CODE,chk): return self.error(400,'Use a valid customer code')
        mid=match[1]
        with closing(db()) as c,c:
            c.execute('BEGIN IMMEDIATE')
            prev=c.execute('SELECT member,code,stamp FROM claim WHERE checkout=?',(chk,)).fetchone()
            if prev:
                if prev[0]!=mid: return self.error(409,'Checkout already used for a different card')
                _,rid,_=prev
            else:
                rec=c.execute('SELECT stamps FROM member WHERE id=?',(mid,)).fetchone()
                if not rec: return self.error(404,'Card not found')
                if rec[0]>=9: return self.error(409,'Reward already unlocked; this demo does not redeem it')
                rid=random()
                c.execute('INSERT INTO claim VALUES (?,?,?,?,NULL)',(chk,mid,rid,int(time.time())+CLAIM_TTL))
        return self.page(box('03 / CHECKOUT QR','Ready to claim.','This QR is valid for five minutes and can add one stamp only.')+'<article>'+qr('/claim/'+rid,'Scan to claim a stamp')+'<a href="'+esc(ORIGIN)+'/claim/'+rid+'">Open claim ↗</a></article><a class="back" href="/staff">New checkout</a>')
if __name__=='__main__':
    print('Local staff: http://127.0.0.1:'+str(PORT)+'/staff', 'Phone: '+ORIGIN+'/join',flush=True)
    ThreadingHTTPServer((os.environ.get('BIND','127.0.0.1'),PORT),App).serve_forever()

