#!/usr/bin/env python3
"""Playwright QA for Dukaan Agent against a local HTTP server.
Run: PYTHONPATH=/home/hatch/workspace/.pydeps python3 qa/qa.py [port]
Writes screenshots into qa/ and prints a PASS/FAIL line per check."""
import sys, time
from playwright.sync_api import sync_playwright
from PIL import Image

PORT = sys.argv[1] if len(sys.argv) > 1 else "8901"
URL = f"http://127.0.0.1:{PORT}/index.html"
results = []
def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + ((" — " + detail) if detail else ""))

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=swiftshader"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL, wait_until="networkidle")
    page.wait_for_timeout(1200)

    # 1. First screen: headline + chat visible without scrolling
    h1 = page.locator("h1").bounding_box()
    chat = page.locator("#chatPanel").bounding_box()
    check("first screen shows headline", h1 and h1["y"] < 900, f"h1 y={h1 and round(h1['y'])}")
    check("chat demo visible on first screen", chat and chat["y"] < 500 and chat["y"] + 200 < 900,
          f"chat y={chat and round(chat['y'])}")
    check("problem->solution->outcome rows present", page.locator(".ledger-row").count() == 3)
    page.screenshot(path="qa/shot-desktop.png")

    # 2. Canvas: buffer sized from the canvas element, non-blank, right shape
    dims = page.evaluate("""() => { const c = document.getElementById('shelfCanvas');
      return {bw: c.width, bh: c.height, cw: c.clientWidth, ch: c.clientHeight}; }""")
    ratio_ok = abs((dims["bw"] / dims["bh"]) - (dims["cw"] / dims["ch"])) < 0.05
    check("canvas buffer matches canvas element aspect", ratio_ok, str(dims))
    page.locator("#shelfCanvas").scroll_into_view_if_needed()
    page.wait_for_timeout(1500)
    page.locator("#shelfWrap").screenshot(path="qa/shot-shelf.png")
    img = Image.open("qa/shot-shelf.png").convert("RGB")
    colors = img.getcolors(maxcolors=1_000_000)
    distinct = len(colors) if colors else 9999
    check("3D canvas is non-blank (many colours)", distinct > 60, f"distinct colours={distinct}")
    greens = sum(n for n, (r, g, b) in (colors or []) if g > r and g > b and g > 60)
    total = img.width * img.height
    check("shelf scene shows green stock boxes", greens / total > 0.01, f"green px={greens/total:.3f}")

    # 3. Click a shelf box -> product card fills
    box = page.locator("#shelfCanvas").bounding_box()
    clicked = False
    for fx in (0.30, 0.42, 0.55, 0.22, 0.65, 0.5):
        for fy in (0.35, 0.5, 0.65, 0.28):
            page.mouse.click(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy)
            page.wait_for_timeout(250)
            if page.locator("#pcBody").is_visible():
                clicked = True
                break
        if clicked:
            break
    check("clicking a shelf box fills the product card", clicked)
    if clicked:
        name = page.locator("#pcName").inner_text()
        check("product card shows a real catalogue item", len(name) > 2, name)

    # 4. Chat: the 3 sample questions
    page.locator("#chatPanel").scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    def ask(text):
        page.fill("#chatInput", text)
        page.click("#chatSend")
        page.wait_for_timeout(600)
        msgs = page.locator("#chatLog .msg.agent").all_inner_texts()
        return msgs[-1] if msgs else ""
    r1 = ask("2 kg atta hai kya?")
    check("chat Q1 stock answer mentions atta + Rs 42", "Atta" in r1 and "42" in r1, r1[:80])
    r2 = ask("kal subah 5 litre doodh book kar do")
    check("chat Q2 books milk order", "Book ho gaya" in r2 and "330" in r2, r2[:80])
    r3 = ask("sabse sasta chawal kaun sa hai?")
    check("chat Q3 cheapest rice is Sona Masoori", "Sona Masoori" in r3, r3[:80])
    page.locator("#chatPanel").screenshot(path="qa/shot-chat.png")

    # 5. Order booked end-to-end lands on the owner's list
    ask("1 kg chini chahiye")
    page.wait_for_timeout(300)
    items = page.locator("#ordersList li").count()
    total_txt = page.locator("#ordersTotal").inner_text()
    check("orders list has the booked orders", items >= 2, f"orders={items}")
    check("day total adds up (330 + 45 = 375)", "375" in total_txt, total_txt)

    # 6. Bench from the page
    page.click("#benchRun")
    page.wait_for_timeout(400)
    score = page.locator("#benchScore").inner_text()
    check("DukaanBench-20 from the page scores 20/20", score.strip() == "20 / 20", score)

    # 7. No dead chips: each quick chip gets an agent reply
    before = page.locator("#chatLog .msg.agent").count()
    page.locator(".chip").first.click()
    page.wait_for_timeout(600)
    after = page.locator("#chatLog .msg.agent").count()
    check("quick-try chip sends and gets a reply", after > before, f"{before}->{after}")

    # 8. Mobile first screen
    page2 = browser.new_page(viewport={"width": 390, "height": 844})
    page2.goto(URL, wait_until="networkidle")
    page2.wait_for_timeout(800)
    page2.screenshot(path="qa/shot-mobile.png")
    mh1 = page2.locator("h1").bounding_box()
    check("mobile: headline on first screen", mh1 and mh1["y"] < 844)

    real_errors = [e for e in errors if "favicon" not in e.lower()]
    check("0 console errors", len(real_errors) == 0, "; ".join(real_errors[:3]))
    browser.close()

failed = [r for r in results if not r[1]]
print(f"\nQA: {len(results) - len(failed)}/{len(results)} passed")
sys.exit(1 if failed else 0)
