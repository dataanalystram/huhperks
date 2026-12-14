"""Generate the private preview QR SVG. Run with the Python qrcode package."""
from pathlib import Path
import qrcode
from qrcode.constants import ERROR_CORRECT_Q

TARGET = 'https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site/#join-preview'
qr = qrcode.QRCode(error_correction=ERROR_CORRECT_Q, border=4)
qr.add_data(TARGET)
qr.make(fit=True)
m = qr.get_matrix()
n = len(m)
parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="216" height="216" viewBox="0 0 {n} {n}"><rect width="{n}" height="{n}" fill="#fff"/><g fill="#161816">']
for y,row in enumerate(m):
    i=0
    while i<n:
        if not row[i]:
            i+=1
            continue
        x=i
        while i<n and row[i]:
            i+=1
        # Square finder patterns; soften only isolated single dark modules elsewhere.
        finder=((y<12 and (x<12 or x>=n-12)) or (y>=n-12 and x<12))
        radius=' rx=".16"' if i-x==1 and not finder else ''
        parts.append(f'<rect x="{x}" y="{y}" width="{i-x}" height="1"{radius}/>')
parts.append('</g></svg>')
Path('dist/assets/join-preview-qr.svg').write_text(''.join(parts)+'\n')
