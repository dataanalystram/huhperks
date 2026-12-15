"""Scope Ram's chatgpt/dist stylesheets under .hp-desk for the v4 port (pages that reuse the prototype's markup)."""
import re,sys
def blocks(s):
  i=0;out=[]
  while i<len(s):
    j=s.find('{',i)
    if j<0:break
    sel=s[i:j].strip()
    if sel.startswith('@'):
      depth=1;k=j+1
      while depth:
        if s[k]=='{':depth+=1
        elif s[k]=='}':depth-=1
        k+=1
      # @page bodies are declarations, not rules: keep them verbatim (design pass 1: poster print sizes)
      out.append((sel,('RAW',s[j+1:k-1]) if sel.startswith('@page') else blocks(s[j+1:k-1])));i=k
    else:
      k=s.find('}',j);out.append((sel,s[j+1:k]));i=k+1
  return out
def pick(bl,want,exclude):
  res=[]
  for sel,body in bl:
    if isinstance(body,list):
      if sel.startswith('@keyframes'):
        name=sel.split()[1]
        if name in want: res.append(sel+'{'+''.join(a+'{'+b+'}' for a,b in body)+'}')
        continue
      inner=pick(body,want,exclude)
      if inner: res.append(sel+'{'+''.join(inner)+'}')
    else:
      parts=[p.strip() for p in sel.split(',')]
      keep=[p for p in parts if any(re.search(r'\.'+re.escape(w)+r'(?![\w-])',p) for w in want) and not any(re.search(r'\.'+re.escape(x)+r'(?![\w-])',p) for x in exclude)]
      if keep: res.append(','.join(keep)+'{'+body+'}')
  return res
ROOT='.hp-desk'
def scope_sel(sel):
  out=[]
  for p in [x.strip() for x in split_top(sel)]:
    if not p: continue
    p=re.sub(r'^body\.desk-mode\s+#main\s+','',p)
    p=re.sub(r'^body(\.[\w-]+)*\s+#main\s+','',p)
    p=re.sub(r'^#main\s+','',p)
    if re.match(r'^(:root|html|body)(\b|$)',p):
      rest=re.sub(r'^(:root|html|body)(\.[\w-]+|\[[^\]]*\])*','',p).strip()
      out.append(ROOT+((' '+rest) if rest else ''))
    else:
      out.append(ROOT+' '+p)
  return ','.join(out)
def split_top(sel):
  parts=[];depth=0;cur=''
  for ch in sel:
    if ch in '([':depth+=1
    elif ch in ')]':depth-=1
    if ch==',' and depth==0: parts.append(cur);cur=''
    else: cur+=ch
  parts.append(cur);return parts
def emit(bl):
  res=[]
  for sel,body in bl:
    if isinstance(body,tuple):
      res.append(sel+'{'+body[1]+'}'); continue
    if isinstance(body,list):
      if sel.startswith('@keyframes') or sel.startswith('@font-face'):
        res.append(sel+'{'+''.join(a+'{'+b+'}' for a,b in body)+'}')
      else:
        res.append(sel+'{'+emit(body)+'}')
    else:
      if sel.startswith('@'): res.append(sel+';'); continue
      res.append(scope_sel(sel)+'{'+body+'}')
  return ''.join(res)

# The prototype's sticky preview columns assume its own 58px nav. Our shell measures its sticky header and the test-mode
# ribbon at runtime (shell.tsx useChromeOffsets -> --k-sticky-top, --k-chrome-h), so the offsets read those variables.
# The fallbacks keep the prototype's 58px when the variables are missing (e.g. a page rendered outside the shell).
def chrome_offsets(css):
  css=css.replace('top:58px;','top:var(--k-sticky-top,58px);')
  css=css.replace('calc(100svh - 58px)','calc(100svh - var(--k-chrome-h,58px))')
  css=css.replace('calc(100dvh - 58px)','calc(100dvh - var(--k-sticky-top,58px))')
  css=css.replace('calc((100svh - 171px)','calc((100svh - var(--k-chrome-h,58px) - 113px)')
  return css

FILES=['style','desk','merchant-messaging','merchant-operations','shop-settings','reward-browser','poster-studio','select-controls','range-controls','starter-plan','shop-tablet','spin-customer']
def scoped(path):
  t=open(path).read()
  t=re.sub(r'/\*.*?\*/','',t,flags=re.S)
  t=t.replace('url("assets/','url("/brand/proto/').replace("url('assets/","url('/brand/proto/").replace('url(assets/','url(/brand/proto/')
  return emit(blocks(t))

# The customer join screen (/j/<code>) is in the public bundle every customer loads, so it gets only the prototype rules it
# uses (the whole file is ~600 KB): the root rules (.hp-desk itself, plain elements, variables), the join screen's classes
# and the custom select control. Same scoping, same port, a smaller file.
JOIN_WANT=['join-preview-page','hp-customer-join','join-preview-shell','join-preview-stack','join-hero','join-merchant','join-merchant-mark','join-screen-title','join-welcome-badge','join-field','join-birthday','join-consent','join-primary','join-wallet-note','join-privacy','join-visit','join-sr-only','sr-only','hp-select-host','hp-select-trigger','hp-select-value','hp-select-chevron','hp-select-popup','hp-select-list','hp-select-option','hp-select-search','hp-select-check','hp-select-group','hp-select-empty','hp-select-result-count']
JOIN_EXCLUDE=['hp-join-embedded','hp-join-success','join-manager','join-phone-screen']
def is_root(part):
  q=re.sub(r'^\.hp-desk(?![\w-])','',part.strip()).strip()
  return '.' not in q and '#' not in q
def pick_join(bl):
  res=[]
  for sel,body in bl:
    if isinstance(body,tuple): continue
    if isinstance(body,list):
      if sel.startswith('@keyframes') or sel.startswith('@font-face') or sel.startswith('@page'): continue
      inner=pick_join(body)
      if inner: res.append(sel+'{'+''.join(inner)+'}')
      continue
    if sel.startswith('@'): continue
    parts=[x.strip() for x in split_top(sel)]
    keep=[x for x in parts if (is_root(x) or '[data-hp-select-enhanced]' in x or any(re.search(r'\.'+re.escape(w)+r'(?![\w-])',x) for w in JOIN_WANT)) and not any(re.search(r'\.'+re.escape(w)+r'(?![\w-])',x) for w in JOIN_EXCLUDE)]
    if keep: res.append(','.join(keep)+'{'+body+'}')
  return res
def join_subset(scoped_css):
  """Rules of the generated (already scoped) desk/proto.css, so both sides share the exact same port."""
  t=open(scoped_css).read()
  t=re.sub(r'/\*.*?\*/','',t,flags=re.S)
  return ''.join(pick_join(blocks(t)))+'\n'

if __name__=='__main__' and sys.argv[1:2]==['--join-only']:
  # regenerate only the join subset from the committed desk/proto.css
  open('src/web/app/desk/proto-join.css','w').write('/* GENERATED by scripts/port-proto-css.py --join-only (join_subset) from desk/proto.css: the customer join screen\'s share of it. Do not edit. */\n'+join_subset('src/web/app/desk/proto.css'))
  print('wrote src/web/app/desk/proto-join.css')
elif __name__=='__main__':
  src=sys.argv[1] if len(sys.argv)>1 else 'chatgpt/dist'
  out=sys.argv[2] if len(sys.argv)>2 else 'src/web/app/desk/proto.css'
  body=''.join('/* '+f+'.css */'+scoped(src+'/'+f+'.css')+'\n' for f in FILES)
  body=chrome_offsets(body)
  open(out,'w').write('/* GENERATED by scripts/port-proto-css.py from Ram\'s chatgpt/dist (main 1c33ff3 + review/chatgpt-dashboard-8d1edf8 3c26d13). Do not edit: change the prototype CSS or the port script.\n   Every selector is scoped under .hp-desk so prototype rules only apply inside ported pages. */\n'+body)
  print('wrote',out,len(body))
  jout=sys.argv[3] if len(sys.argv)>3 else 'src/web/app/desk/proto-join.css'
  jbody=join_subset(out)
  open(jout,'w').write('/* GENERATED by scripts/port-proto-css.py --join-only (join_subset) from desk/proto.css: the customer join screen\'s share of it. Do not edit. */\n'+jbody)
  print('wrote',jout,len(jbody))
