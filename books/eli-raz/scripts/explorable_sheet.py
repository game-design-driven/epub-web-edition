# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.64.1","pillow"]
# ///
"""Contact sheets of the interactive explainers, to judge a drawing by eye: one image per figure and width.
Usage: uv run scripts/explorable_sheet.py WEB_DIR OUT_DIR FIG[,FIG..] [widths=393,1280] [theme=light] [fractions=0,0.5,1] [height=1500]"""
import functools, http.server, threading, sys, glob, io
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
web,out,figs=sys.argv[1],Path(sys.argv[2]),sys.argv[3].split(",")
opt=dict(a.split("=") for a in sys.argv[4:])
widths=[int(w) for w in opt.get("widths","393,1280").split(",")]; theme=opt.get("theme","light"); fr=[float(x) for x in opt.get("fractions","0,0.5,1").split(",")]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
s=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=web))
threading.Thread(target=s.serve_forever,daemon=True).start()
exe=sorted(glob.glob(str(Path.home()/".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell")))[-1]
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=exe)
    for w in widths:
        c=b.new_context(viewport={"width":w,"height":int(opt.get("height","1500"))},service_workers="block",reduced_motion="reduce",color_scheme=theme,device_scale_factor=2 if w<500 else 1)
        g=c.new_page(); errs=[]; g.on("pageerror",lambda e:errs.append(str(e)))
        g.goto(f"http://127.0.0.1:{s.server_port}/#{figs[0]}")
        g.add_style_tag(content="header,.nav,.site-nav,.rail,.lang-fab,.back-chip,[class*=fab]{visibility:hidden!important}")
        for f in figs:
            try:
                g.evaluate("id=>{location.hash='#'+id;document.getElementById(id).scrollIntoView({block:'start'})}",f)
                box=g.locator(f"#{f} .explorable"); g.locator(f"#{f} .xp-range").wait_for(timeout=20000)
                g.wait_for_timeout(700); ims=[]
                for x in fr:
                    g.evaluate("""([id,x])=>{const i=document.querySelector('#'+id+' .xp-range');i.value=+i.min+(i.max-i.min)*x;i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))}""",[f,x])
                    g.wait_for_timeout(450); ims.append(Image.open(io.BytesIO(box.screenshot())))
                W=sum(i.width for i in ims)+20*(len(ims)-1); H=max(i.height for i in ims)
                sh=Image.new("RGB",(W,H),"#888"); x0=0
                for i in ims: sh.paste(i,(x0,0)); x0+=i.width+20
                k=min(1,1900/W); sh.resize((int(W*k),int(H*k))).save(out/f"{f}-{w}-{theme}.png")
            except Exception as e: print(f,w,"FAILED",str(e)[:200])
        print(w,"errors",errs)
