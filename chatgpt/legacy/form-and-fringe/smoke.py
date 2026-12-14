from urllib.request import build_opener,HTTPRedirectHandler,Request
from urllib.parse import urlencode
from urllib.error import HTTPError
import re,sys
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a): return None
op=build_opener(NoRedirect)
def req(root,p,fields=None):
    data=None if fields is None else urlencode(fields).encode()
    try: r=op.open(Request(root+p,data=data),timeout=4)
    except HTTPError as e: r=e
    with r: return r.status,r.headers,r.read()
root,phone=sys.argv[1:]
assert req(root,'/')[0]==200
assert req(phone,'/join')[0]==200
assert req(phone,'/staff')[0]==403
assert req(phone,'/qr/join')[2][:8]==b'\x89PNG\r\n\x1a\n'
s,h,_=req(phone,'/join',{})
assert s==303
card=h['Location']; member=card.rsplit('/',1)[1]
assert b'0 of 9 stamps' in req(phone,card)[2]
assert req(phone,'/qr'+card)[2][:8]==b'\x89PNG\r\n\x1a\n'
def fields():
    s,h,b=req(root,'/staff')
    assert s==200
    return {k.decode():v.decode() for k,v in re.findall(rb'name="(token|checkout)" value="([^"]+)"',b)}|{'member':member}
f=fields()
assert req(phone,'/staff',f)[0]==403
def checkout(f):
    code,_,body=req(root,'/staff',f)
    assert code==200
    return re.search(rb'(/claim/[-A-Za-z0-9_]{16})',body)[1].decode()
claim=checkout(f)
assert checkout(f)==claim
assert b'0 of 9 stamps' in req(phone,card)[2]
assert req(phone,'/qr'+claim)[2][:8]==bytes.fromhex('89504e470d0a1a0a')
assert b'Claim my stamp' in req(phone,claim)[2]
assert b'0 of 9 stamps' in req(phone,card)[2]
s,h,_=req(phone,claim,{})
assert s==303
reveal=h['Location']
assert b'Stamp 1 of 9' in req(phone,reveal)[2]
assert req(phone,claim,{})[1]['Location']==reveal
assert b'1 of 9 stamps' in req(phone,card)[2]
for i in range(2,10):
    c=checkout(fields())
    rr=req(phone,c,{})[1]['Location']
    assert (str(i)+' of 9 stamps').encode() in req(phone,card)[2] or i==9
assert b'Your next standard haircut is free' in req(phone,card)[2]
assert req(root,'/staff',fields())[0]==409
print('PASS: LAN join, card/QR, staff access, claim preview, single-use claim, scratch reveal, reward threshold')
