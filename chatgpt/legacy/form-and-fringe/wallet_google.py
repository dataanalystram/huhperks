"""Google Wallet API adapter. Network calls require explicit staff action and config."""
import base64, json, os, re, time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError

API='https://walletobjects.googleapis.com/walletobjects/v1'
ID=re.compile(r'[A-Za-z0-9_-]{16}')
ISSUER=re.compile(r'[0-9]{5,32}')

def configured():
    return all(os.environ.get(k) for k in ('WALLET_ISSUER_ID','WALLET_CREDENTIALS_FILE','WALLET_LOGO_URL'))

def valid_https(value):
    p=urlsplit(value)
    return p.scheme=='https' and bool(p.hostname) and p.username is None and p.password is None

def cfg():
    issuer=os.environ['WALLET_ISSUER_ID']
    logo=os.environ['WALLET_LOGO_URL']
    if not ISSUER.fullmatch(issuer) or not valid_https(logo):
        raise ValueError('Invalid Google Wallet issuer or HTTPS logo URL')
    return issuer, issuer+'.form_and_fringe_demo', logo

def phone_theme():
    return os.environ.get('WALLET_THEME')=='phone'

def klass():
    _,class_id,logo=cfg()
    return {'id':class_id,'issuerName':'Form & Fringe','programName':'Studio Phone Pass (Demo)' if phone_theme() else 'The Studio Card','reviewStatus':'UNDER_REVIEW','hexBackgroundColor':'#F1F2F4' if phone_theme() else '#243f35','programLogo':{'sourceUri':{'uri':logo}},'classTemplateInfo':stamp_template(),'multipleDevicesAndHoldersAllowedStatus':'ONE_USER_ALL_DEVICES'}

def points(n):
    if type(n) is not int or not 0<=n<=9:
        raise ValueError('Invalid stamp count')
    return {'label':'Stamps','balance':{'int':n}}

def stamp_display(n):
    points(n)
    if phone_theme():
        return [{'id':'stamp_progress','header':'Phone stamps','body':f'{n} of 9'},
                {'id':'stamp_dots','header':'Progress','body':''.join('▰' if i < n else '▱' for i in range(9))},
                {'id':'stamp_reward','header':'Demo accessory offer','body':'Demo reward unlocked' if n == 9 else 'Collect 9 stamps to unlock a demo accessory reward. Not a real offer.'}]

    return [{'id':'stamp_progress','header':'Stamps earned','body':f'{n} of 9'},
            {'id':'stamp_dots','header':'Your stamp card','body':' '.join('●' if i < n else '○' for i in range(9))},
            {'id':'stamp_reward','header':'Reward','body':'Your next standard haircut is free' if n == 9 else 'Earn nine stamps for a free standard haircut'}]

def stamp_template():
    return {'cardTemplateOverride':{'cardRowTemplateInfos':[
        {'oneItem':{'item':{'firstValue':{'fields':[{'fieldPath':"object.textModulesData['stamp_progress']"}]}}}},
        {'oneItem':{'item':{'firstValue':{'fields':[{'fieldPath':"object.textModulesData['stamp_dots']"}]}}}}]}}

def obj(member,n,invite=None):
    if not ID.fullmatch(member):
        raise ValueError('Invalid demo member code')
    issuer,class_id,_=cfg()
    data={'id':issuer+'.studio_'+member,'classId':class_id,'state':'ACTIVE','accountId':member,
          'barcode':{'type':'QR_CODE','value':member},'loyaltyPoints':points(n),'textModulesData':stamp_display(n)}
    if invite is not None:
        if not valid_https(invite): raise ValueError('Referral must use HTTPS')
        data['linksModuleData']={'uris':[{'id':'studio_invite','uri':invite,'description':'Invite a friend'}]}
    return data

def auth():
    from google.oauth2.service_account import Credentials
    from google.auth.transport.requests import Request as GoogleRequest
    c=Credentials.from_service_account_file(os.environ['WALLET_CREDENTIALS_FILE'],scopes=['https://www.googleapis.com/auth/wallet_object.issuer'])
    if c._token_uri!='https://oauth2.googleapis.com/token':
        raise ValueError('Expected Google OAuth token endpoint')
    c.refresh(GoogleRequest())
    return c

def request(credential,method,path,body=None):
    req=Request(API+'/'+path,method=method,data=json.dumps(body).encode() if body is not None else None,
                headers={'Authorization':'Bearer '+credential.token,'Content-Type':'application/json'})
    with urlopen(req,timeout=10) as res: return json.load(res)

def ensure(credential,path,payload):
    try: return request(credential,'POST',path,payload)
    except HTTPError as e:
        if e.code!=409: raise
        return request(credential,'GET',path+'/'+payload['id'])

def signed_link(credential,object_id):
    from google.auth import jwt
    claims={'iss':credential.service_account_email,'aud':'google','typ':'savetowallet','iat':int(time.time()),'payload':{'loyaltyObjects':[{'id':object_id}]}}
    return 'https://pay.google.com/gp/v/save/'+jwt.encode(credential.signer,claims).decode('ascii')

def issue(member,n,invite=None):
    c=auth()
    ensure(c,'loyaltyClass',klass())
    data=obj(member,n,invite)
    ensure(c,'loyaltyObject',data)
    return signed_link(c,data['id'])

def sync(member,n):
    c=auth()
    data=obj(member,n)
    return request(c,'PATCH','loyaltyObject/'+data['id'],{'loyaltyPoints':data['loyaltyPoints'],'textModulesData':data['textModulesData']})

if __name__=='__main__':
    import sys
    if len(sys.argv)!=4 or sys.argv[1] not in ('issue','sync'):
        sys.exit('Use: python3 wallet_google.py issue|sync MEMBER_CODE STAMPS')
    command,member,n=sys.argv[1],sys.argv[2],int(sys.argv[3])
    if command=='issue': print(issue(member,n))
    else: print(sync(member,n)['loyaltyPoints']['balance']['int'])
