import os

BASE_DIR = os.path.abspath(os.path.dirname(__file__))

class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'excel-updates-secret-key-2026'
    
    UPLOAD_FOLDER = os.path.join(BASE_DIR, 'uploads')
    TEMPLATES_FOLDER = os.path.join(BASE_DIR, 'uploads', 'templates')
    DAILY_LIST_FOLDER = os.path.join(BASE_DIR, 'uploads', 'daily_list')
    REPORTS_FOLDER = os.path.join(BASE_DIR, 'reports')
    
    MAX_CONTENT_LENGTH = 50 * 1024 * 1024
    
    ALLOWED_EXTENSIONS = {'xlsx', 'xls'}
    
    SCHEDULER_API_ENABLED = True
    
    @staticmethod
    def ensure_directories():
        for directory in [Config.UPLOAD_FOLDER, Config.TEMPLATES_FOLDER, 
                         Config.DAILY_LIST_FOLDER, Config.REPORTS_FOLDER]:
            if not os.path.exists(directory):
                os.makedirs(directory)
