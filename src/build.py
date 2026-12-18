# Builds the website (../index.html) and, if Stockfish files are present, the offline copy (out/OpeningLab.html).
# Run from this src/ folder:  python3 build.py
import base64, os, re, subprocess, tarfile
here = os.path.dirname(os.path.abspath(__file__)); os.chdir(here)
def fetch(pkg, member, dest):
    if os.path.exists(dest): return True
    try:
        os.makedirs('deps', exist_ok=True)
        tgz = subprocess.check_output(['npm', 'pack', pkg, '--silent'], cwd='deps').decode().strip().splitlines()[-1]
        with tarfile.open('deps/' + tgz) as t: open(dest, 'wb').write(t.extractfile(member).read())
        return True
    except Exception as e: print('could not fetch', pkg, e); return False
fetch('chess.js@1.4.0', 'package/dist/esm/chess.js', 'deps/chess.js')
shell = open('shell.html').read()
chess = open('deps/chess.js').read()
chess = re.sub(r'\nexport \{[^}]*\};\s*\n//# sourceMappingURL=.*', '\n', chess)
lic = "/*! chess.js (BSD-2-Clause) (c) Jeff Hlywa. Stockfish 18 (GPLv3, https://stockfishchess.org) via stockfish.js by Nathan Rugg — https://github.com/nmrugg/stockfish.js */\n"
app = open('app.js').read()
fill = lambda wasm, js: shell.replace('/*SF_WASM*/', wasm).replace('/*SF_JS*/', js).replace('/*CHESSJS*/', lic + chess).replace('/*LIBRARY*/', open('library.js').read() + '\n' + open('eco.js').read() + '\n' + open('plans.js').read()).replace('/*FEATURED*/', open('featured.js').read()).replace('/*APP*/', app)
open('../index.html', 'w').write(fill('', '')); print('website  -> ../index.html')
sfb = 'package/bin/stockfish-18-lite-single'
if fetch('stockfish@18.0.7', sfb + '.js', 'deps/sf.js') and fetch('stockfish@18.0.7', sfb + '.wasm', 'deps/sf.wasm'):
    sfjs = open('deps/sf.js').read().replace('listener:function(e){postMessage(e)}}', 'listener:function(e){postMessage(e)},wasmBinary:self.__wasm}')
    if True:
        os.makedirs('out', exist_ok=True)
        open('out/OpeningLab.html', 'w').write(fill(base64.b64encode(open('deps/sf.wasm', 'rb').read()).decode(), base64.b64encode(sfjs.encode()).decode()))
        print('offline  -> out/OpeningLab.html')
