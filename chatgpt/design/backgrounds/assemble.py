from PIL import Image,ImageDraw,ImageFont,ImageOps,ImageEnhance
from pathlib import Path
import numpy as np, argparse, re, zipfile

ROOT=Path(__file__).parent
OUTPUT=ROOT/'export'
OUTPUT.mkdir(exist_ok=True)
groups=[
 ("Night Cartography",["Blue Topography","Oxblood Deco","Pine Contours","Bronze Terrazzo","Plum Jacquard"]),
 ("Printed Matter",["Oyster Paper","Sage Halftone","Indigo Weave","Brick Blockprint","Slate Offset"]),
 ("Arcade After Hours",["Cobalt Maze","Jade CRT","Cassis Interference","Petrol Carbon","Espresso Halftone"]),
 ("Material Studio",["Anodised Midnight","Violet Foil","Moss Mineral","Glazed Porcelain","Pressed Terracotta"]),
]
def cuts(im):
 w,h=im.size
 a=np.asarray(im.resize((144,h))).astype(float)
 def boundaries(center,s):
  low=max(s+1,center-int(h*.074))
  high=min(h-2,center+int(h*.074))
  candidates=[]
  for y in range(low,high):
   q=abs(a[y-5:y].mean(axis=0)-a[y:y+5].mean(axis=0)).mean()
   candidates.append(q-(abs(y-center)/(h*.2))*5)
  return int(low+np.argmax(candidates))
 result=[0]
 for k in range(1,5):result.append(boundaries(int(h*k/5),result[-1]))
 return result+[h]
def compact(path,name,idx):
 im=Image.open(path).convert("RGB")
 edges=cuts(im)
 print(name, im.size,edges,flush=True)
 for j,(lo,hi) in enumerate(zip(edges,edges[1:])):
  padding=max(3,int(im.height*.014))
  crop=im.crop((0,lo+(padding if j else 0),im.width,hi-(padding if j!=4 else 0)))
  yield crop.resize((1032,352),Image.Resampling.LANCZOS)
def export(indices, images):
 idx=indices
 group, titles=groups[idx]
 font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
 bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
 text=lambda n:ImageFont.truetype(font,n)
 strong=lambda n:ImageFont.truetype(bold,n)
 W=1000; rows=5
 board=Image.new('RGB',(W,1770),'#111116'); d=ImageDraw.Draw(board)
 d.text((40,29),'HUHPERKS  /  WALLET BACKGROUNDS',font=strong(17),fill='#d4ff62')
 d.text((40,58),group,font=strong(40),fill='#faf7fa')
 d.text((40,112),f'COLLECTION 0{idx+1} OF 04   •   BACKGROUND ART ONLY',font=text(16),fill='#b5afb9')
 for j,(title,im) in enumerate(zip(titles,images)):
  n=idx*5+j+1; file=OUTPUT/f'{n:02d}-{re.sub("[^a-z0-9]+","-",title.lower())}.png'
  im.save(file,optimize=True)
  y=160+j*310
  d.text((40,y),f'{n:02d}',font=strong(16),fill='#d4ff62')
  d.text((78,y-2),title,font=strong(19),fill='#f6f2f6')
  q=im.resize((855,round(855*352/1032)),Image.Resampling.LANCZOS)
  q.thumbnail((855,267))
  board.paste(q,(40,y+29))
 board.save(OUTPUT/f'{idx+1:02d}-collection-{group.lower().replace(" ","-")}.jpg',quality=92,optimize=True)
def archive():
 files=sorted(OUTPUT.glob('[0-9][0-9]-*.png'))
 assert len(files)==20
 assert len(set(f.read_bytes() for f in files))==len(files)
 assert all(Image.open(f).size==(1032,352) for f in files)
 with zipfile.ZipFile(OUTPUT/'HuhPerks-20-Wallet-Backgrounds.zip','w',zipfile.ZIP_DEFLATED) as z:
  for f in files: z.write(f,f.name)
 print(f'20 verified PNGs; combined archive {(OUTPUT/"HuhPerks-20-Wallet-Backgrounds.zip").stat().st_size/1e6:.2f} MB')
if __name__=='__main__':
 p=argparse.ArgumentParser()
 p.add_argument('paths',nargs=4)
 a=p.parse_args()
 for k,path in enumerate(a.paths): export(k,compact(path,groups[k][0],k))
 archive()
