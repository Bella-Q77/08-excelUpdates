from app import create_app
from config import Config
import webbrowser
import threading
import time

app = create_app()

def open_browser():
    time.sleep(1.5)
    webbrowser.open_new('http://localhost:5000/')

if __name__ == '__main__':
    Config.ensure_directories()
    
    open_browser_thread = threading.Thread(target=open_browser, daemon=True)
    open_browser_thread.start()
    
    print('=' * 50)
    print('Excel 自动化更新工具')
    print('=' * 50)
    print(f'服务地址: http://localhost:5000')
    print(f'模板文件夹: {app.config["TEMPLATES_FOLDER"]}')
    print(f'清单文件夹: {app.config["DAILY_LIST_FOLDER"]}')
    print(f'报表文件夹: {app.config["REPORTS_FOLDER"]}')
    print('=' * 50)
    print('按 Ctrl+C 停止服务')
    
    app.run(host='0.0.0.0', port=5000, debug=False, threaded=True)
