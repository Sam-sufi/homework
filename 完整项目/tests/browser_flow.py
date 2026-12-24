# 可选的端到端测试，需要 Playwright 和 Chromium。
import sys
import tempfile
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import create_server


def run(browser, url):
    errors = []
    def login(role, width):
        page = browser.new_page(viewport={'width':width, 'height':850})
        page.set_default_timeout(8000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.goto(url+'#login')
        page.click(f'[data-demo={role}]')
        page.locator('#login').evaluate('form=>form.requestSubmit()')
        page.wait_for_selector('#search')
        return page

    buyer = login('buyer', 1280)
    seller = login('seller', 390)
    try:
        buyer.goto(url+'#detail/1')
        buyer.click('[data-action=contact]')
        buyer.fill('#offer input','1.25')
        buyer.click('#offer button')
        buyer.get_by_text('待回复',exact=False).first.wait_for()
        seller.goto(url+'#detail/1')
        seller.click('[data-action=decide_offer][data-approve]')
        buyer.get_by_text('按议定价 ¥1.25').wait_for()
        buyer.click('[data-action=order]')
        buyer.get_by_text('已预订',exact=False).first.wait_for()
        seller.goto(url+'#orders')
        seller.click('[data-action=accept]')
        for area in ['北区学生公寓','甬江公寓','西区公寓','东区公寓','北校区','东校区','西校区','自定义']:
            seller.select_option('[name=area]',label=area)
            if area=='自定义':
                assert seller.is_visible('[name=other]')
            else:
                assert seller.locator('[name=branch] option').count()==(11 if '公寓' in area else 5)
        seller.select_option('[name=area]',label='甬江公寓')
        seller.select_option('[name=branch]',label='10号楼')
        assert seller.evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth')
        seller.click('#handoff button:last-child')
        seller.get_by_text('甬江公寓10号楼',exact=False).first.wait_for()
        buyer.goto(url+'#wants')
        buyer.click('summary')
        for k,v in [('title','台灯求购'),('budget','25'),('body','需要可调亮度')]:
            buyer.fill(f'#post_want [name={k}]',v)
        buyer.click('#post_want button')
        buyer.get_by_text('台灯求购',exact=True).wait_for()
        buyer.evaluate("document.querySelector('#toast').textContent=''")
        buyer.fill('#wanted-search input','台灯')
        with buyer.expect_response(lambda r: '/api/wants?' in r.url):
            buyer.click('#wanted-search button')
        assert not buyer.locator('#toast').inner_text(), buyer.locator('#toast').inner_text()
        buyer.get_by_text('台灯求购',exact=True).wait_for()
        seller.goto(url+'#publish')
        seller.wait_for_selector('#photo')
        import base64
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
        seller.set_input_files('#photo',[dict(name=f'{i}.png',mimeType='image/png',buffer=png) for i in range(4)])
        seller.locator('#previews input').last.check()
        assert seller.evaluate('document.querySelector("#publish").photos.cover')==3
        assert not errors, errors
        print('Browser flow OK')
    finally:
        for p in (buyer,seller):
            print(p.url, p.locator('body').inner_text()[-200:], errors)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        server=create_server(port=0,db_path=Path(tmp)/'test.db')
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            browser=pw.chromium.launch()
            run(browser,f'http://127.0.0.1:{server.server_port}/')
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
