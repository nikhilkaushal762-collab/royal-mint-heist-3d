import os
import sys
import json
import time
import threading
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

DIST_DIR = "/home/antigravity/royal-mint-heist-3d/dist"
OUT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/e977ad69-042b-4782-ac5b-ae5d22876881/scratch"
os.makedirs(OUT_DIR, exist_ok=True)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=DIST_DIR)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server, port


def main():
    server, port = start_server()
    url = f"http://127.0.0.1:{port}/index.html"
    console_errors = []
    page_errors = []
    bad_requests = []
    external_requests = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
                "--no-sandbox",
            ],
        )
        context = browser.new_context(
            viewport={"width": 1204, "height": 540},  # Exact Vivo T4x 2408x1080 20:9 aspect ratio
            device_scale_factor=1,
            has_touch=True,
            is_mobile=True,
        )
        page = context.new_page()

        page.on(
            "console",
            lambda msg: console_errors.append(msg.text)
            if msg.type == "error"
            else None,
        )
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.on(
            "response",
            lambda res: bad_requests.append(f"{res.status} {res.url}")
            if res.status >= 400
            else None,
        )
        page.on(
            "request",
            lambda req: external_requests.append(req.url)
            if req.url.startswith("http")
            and not req.url.startswith(f"http://127.0.0.1:{port}")
            else None,
        )

        print(f"Opening {url} ...")
        page.goto(url, wait_until="domcontentloaded", timeout=20000)

        # Wait for boot screen to fade out into title screen
        page.wait_for_function(
            "() => typeof window.__heistDebug === 'function' && window.__heistDebug().mode === 'title'",
            timeout=25000,
        )
        page.wait_for_timeout(800)
        title_visible = page.locator("#title-screen").is_visible()
        boot_hidden = not page.locator("#boot-screen").is_visible()
        print("Boot complete:", {"title_visible": title_visible, "boot_hidden": boot_hidden})
        page.screenshot(path=os.path.join(OUT_DIR, "smoke_01_title.png"))

        dbg_title = page.evaluate("() => window.__heistDebug()")
        print("Title debug:", json.dumps(dbg_title))

        # Enter the Mint
        page.locator("#btn-deploy").click()
        page.wait_for_timeout(600)
        dbg_play = page.evaluate("() => window.__heistDebug()")
        print("Playing debug:", json.dumps(dbg_play))
        assert dbg_play["mode"] == "playing", f"Expected mode=playing, got {dbg_play['mode']}"
        assert page.locator("#hud").is_visible(), "HUD should be visible"
        page.screenshot(path=os.path.join(OUT_DIR, "smoke_02_lobby.png"))

        # Test Movement (W + Shift)
        start_x, start_z = dbg_play["x"], dbg_play["z"]
        page.keyboard.down("KeyW")
        page.keyboard.down("ShiftLeft")
        page.wait_for_timeout(950)
        page.keyboard.up("ShiftLeft")
        page.keyboard.up("KeyW")
        page.wait_for_timeout(200)
        dbg_moved = page.evaluate("() => window.__heistDebug()")
        print("After move:", json.dumps(dbg_moved))
        moved_dist = ((dbg_moved["x"] - start_x) ** 2 + (dbg_moved["z"] - start_z) ** 2) ** 0.5
        print(f"Moved distance: {moved_dist:.2f}m")
        assert moved_dist > 0.5, f"Player did not move! dist={moved_dist}"

        # Test Character Switching (1 -> 2 Palermo -> 3 Berlin)
        page.locator("#crew-btn-1").tap()
        page.wait_for_timeout(600)
        dbg_p = page.evaluate("() => window.__heistDebug()")
        print("Switched to Palermo:", dbg_p["crewName"], dbg_p["activeCrewIdx"])
        assert dbg_p["activeCrewIdx"] == 1 and dbg_p["crewName"] == "PALERMO"

        page.locator("#crew-btn-2").tap()
        page.wait_for_timeout(600)
        dbg_b = page.evaluate("() => window.__heistDebug()")
        print("Switched to Berlin:", dbg_b["crewName"], dbg_b["activeCrewIdx"])
        assert dbg_b["activeCrewIdx"] == 2 and dbg_b["crewName"] == "BERLIN"

        # Test Firing
        ammo_before = dbg_b["mag"]
        page.keyboard.down("Space")
        page.wait_for_timeout(550)
        page.keyboard.up("Space")
        page.wait_for_timeout(150)
        dbg_shot = page.evaluate("() => window.__heistDebug()")
        print(f"Ammo before={ammo_before}, after={dbg_shot['mag']}")
        assert dbg_shot["mag"] < ammo_before, "Firing did not consume ammo!"

        # Switch back to Professor & trigger Pulse skill
        page.locator("#crew-btn-0").tap()
        page.wait_for_timeout(500)
        page.locator("#btn-skill").tap()
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(OUT_DIR, "smoke_03_action_pulse.png"))

        # Test Pause menu & preset toggle
        page.locator("#btn-pause").click()
        page.wait_for_timeout(200)
        assert page.locator("#pause-menu").is_visible(), "Pause menu did not open"
        page.locator("[data-preset='low']").click()
        page.wait_for_timeout(200)
        dbg_low = page.evaluate("() => window.__heistDebug()")
        assert dbg_low["preset"] == "low", "Failed to toggle Low preset"
        page.locator("[data-preset='balanced']").click()
        page.locator("#btn-resume").click()
        page.wait_for_timeout(200)

        browser.close()
    server.shutdown()

    print("\n=== SMOKE TEST SUMMARY ===")
    print("Console errors:", console_errors)
    print("Page errors:", page_errors)
    print("Bad HTTP responses:", bad_requests)
    print("External requests:", external_requests)

    if console_errors or page_errors or bad_requests or external_requests:
        sys.exit(1)
    print("ALL CHECKS PASSED CLEANLY!")


if __name__ == "__main__":
    main()
