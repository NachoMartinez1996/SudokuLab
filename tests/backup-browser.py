"""Prueba con un perfil de navegador nuevo y datos exclusivamente ficticios."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
import json
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
key="sudoku-lab-game-v2:/"
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(args=['--no-sandbox'])
  ctx=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
  page=ctx.new_page()
  page.goto(f'http://127.0.0.1:{server.server_port}/')
  page.locator("#sudokuBoard .cell, #sudokuBoard [role=gridcell]").first.wait_for()
  page.wait_for_function('key=>localStorage.getItem(key)!==null',arg=key)
  assert page.locator('#pwa-dock').evaluate("e=>getComputedStyle(e).position==='fixed' && Math.abs(e.getBoundingClientRect().bottom-innerHeight)<1 && e.getBoundingClientRect().width<=innerWidth")
  for selector in ('.app-version','#pwa-share-open','#pwa-update-check','#pwa-settings-open'): expect(page.locator('#pwa-dock '+selector)).to_be_visible()
  page.locator('#pwa-share-open').click();expect(page.locator('#pwa-share-dialog')).to_be_visible();page.locator('#pwa-share-close').click()
  page.locator('#pwa-settings-open').click();expect(page.locator('#pwa-settings-menu .pwa-appearance')).to_be_visible()
  page.locator('#pwa-settings-close').click();expect(page.locator('#pwa-settings-open')).to_be_focused()
  page.locator('#pwa-settings-open').click()
  page.locator('#exportGameBackup').evaluate("e=>e.closest('details').open=true")
  with page.expect_download() as info:
   page.locator('#exportGameBackup').click()
  backup=json.loads(info.value.path().read_text(encoding='utf-8'))
  assert backup['format']=="sudoku-lab-backup" and backup['version']==1
  assert backup["game"]
  old=json.loads(page.evaluate('key=>localStorage.getItem(key)',key))
  def upload(obj):
   page.locator('#gameBackupFile').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps(obj).encode()})
  upload({'format':'invalid','version':1})
  expect(page.locator('#gameBackupStatus')).to_contain_text("No se pudo importar")
  assert json.loads(page.evaluate('key=>localStorage.getItem(key)',key))['board'] == old['board']
  backup['game']['mistakes'] = 17
  upload(backup)
  page.locator('#pwa-dialog-cancel').click()
  assert json.loads(page.evaluate('key=>localStorage.getItem(key)',key))['mistakes'] == old['mistakes']
  upload(backup)
  page.locator('#pwa-dialog-accept').click()
  page.wait_for_function("key=>!!localStorage.getItem(key)",arg=key)
  expect(page.locator('#gameBackupStatus')).to_contain_text("Partida importada")
  state=json.loads(page.evaluate('key=>localStorage.getItem(key)',key))
  assert state['mistakes'] == 17,state
  page.reload()
  page.wait_for_function('key=>localStorage.getItem(key)!==null',arg=key)
  state=json.loads(page.evaluate('key=>localStorage.getItem(key)',key))
  assert state['mistakes'] == 17,state
  browser.close()
finally:
 server.shutdown()
print('OK: exportación, rechazo de copia inválida, cancelación, importación y recuperación tras recargar.')
