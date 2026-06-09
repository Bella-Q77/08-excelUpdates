from flask import Flask, jsonify, request, send_from_directory, render_template
from flask_cors import CORS
import os
import sys
import glob
from datetime import datetime
import json

from config import Config
from app.services.excel_service import ExcelService, ProcessingConfig, DataMapping
from app.services.scheduler_service import SchedulerService

def create_app():
    app = Flask(__name__, 
                template_folder=os.path.join(os.path.dirname(os.path.dirname(__file__)), 'templates'),
                static_folder=os.path.join(os.path.dirname(os.path.dirname(__file__)), 'static'))
    
    app.config.from_object(Config)
    
    CORS(app)
    
    Config.ensure_directories()
    
    excel_service = ExcelService()
    scheduler_service = SchedulerService()
    
    mappings_file = os.path.join(app.config['UPLOAD_FOLDER'], 'saved_mappings.json')
    
    def load_saved_mappings():
        if os.path.exists(mappings_file):
            try:
                with open(mappings_file, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except:
                return {}
        return {}
    
    def save_mappings(mappings):
        try:
            with open(mappings_file, 'w', encoding='utf-8') as f:
                json.dump(mappings, f, ensure_ascii=False, indent=2)
        except Exception as e:
            app.logger.error(f'保存映射失败: {e}')
    
    @app.route('/')
    def index():
        return render_template('index.html')
    
    @app.route('/api/health')
    def health_check():
        return jsonify({'status': 'ok', 'message': '服务运行正常'})
    
    @app.route('/api/files/templates', methods=['GET'])
    def list_templates():
        templates = []
        if os.path.exists(app.config['TEMPLATES_FOLDER']):
            for filename in os.listdir(app.config['TEMPLATES_FOLDER']):
                if filename.endswith(('.xlsx', '.xls')):
                    filepath = os.path.join(app.config['TEMPLATES_FOLDER'], filename)
                    templates.append({
                        'name': filename,
                        'full_path': filepath,
                        'size': os.path.getsize(filepath),
                        'modified': os.path.getmtime(filepath)
                    })
        return jsonify({'templates': templates})
    
    @app.route('/api/files/daily-list', methods=['GET'])
    def list_daily_list():
        daily_list = []
        if os.path.exists(app.config['DAILY_LIST_FOLDER']):
            for filename in os.listdir(app.config['DAILY_LIST_FOLDER']):
                if filename.endswith(('.xlsx', '.xls')):
                    filepath = os.path.join(app.config['DAILY_LIST_FOLDER'], filename)
                    daily_list.append({
                        'name': filename,
                        'full_path': filepath,
                        'size': os.path.getsize(filepath),
                        'modified': os.path.getmtime(filepath)
                    })
        return jsonify({'daily_list': daily_list})
    
    @app.route('/api/files/reports', methods=['GET'])
    def list_reports():
        reports = []
        if os.path.exists(app.config['REPORTS_FOLDER']):
            for filename in os.listdir(app.config['REPORTS_FOLDER']):
                if filename.endswith(('.xlsx', '.xls')):
                    filepath = os.path.join(app.config['REPORTS_FOLDER'], filename)
                    reports.append({
                        'name': filename,
                        'full_path': filepath,
                        'size': os.path.getsize(filepath),
                        'modified': os.path.getmtime(filepath)
                    })
        return jsonify({'reports': reports})
    
    @app.route('/api/upload/template', methods=['POST'])
    def upload_template():
        if 'files' not in request.files:
            return jsonify({'status': 'error', 'message': '没有文件'}), 400
        
        files = request.files.getlist('files')
        if not files or files[0].filename == '':
            return jsonify({'status': 'error', 'message': '没有选择文件'}), 400
        
        uploaded = []
        for file in files:
            if file and allowed_file(file.filename):
                filename = file.filename
                filepath = os.path.join(app.config['TEMPLATES_FOLDER'], filename)
                file.save(filepath)
                uploaded.append(filename)
        
        if uploaded:
            return jsonify({
                'status': 'success', 
                'message': f'成功上传 {len(uploaded)} 个文件',
                'filenames': uploaded
            })
        
        return jsonify({'status': 'error', 'message': '不支持的文件格式'}), 400
    
    @app.route('/api/upload/daily-list', methods=['POST'])
    def upload_daily_list():
        if 'files' not in request.files:
            return jsonify({'status': 'error', 'message': '没有文件'}), 400
        
        files = request.files.getlist('files')
        if not files or files[0].filename == '':
            return jsonify({'status': 'error', 'message': '没有选择文件'}), 400
        
        uploaded = []
        for file in files:
            if file and allowed_file(file.filename):
                filename = file.filename
                filepath = os.path.join(app.config['DAILY_LIST_FOLDER'], filename)
                file.save(filepath)
                uploaded.append(filename)
        
        if uploaded:
            return jsonify({
                'status': 'success', 
                'message': f'成功上传 {len(uploaded)} 个文件',
                'filenames': uploaded
            })
        
        return jsonify({'status': 'error', 'message': '不支持的文件格式'}), 400
    
    @app.route('/api/files/template/<filename>', methods=['DELETE'])
    def delete_template(filename):
        filepath = os.path.join(app.config['TEMPLATES_FOLDER'], filename)
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
                return jsonify({'status': 'success', 'message': '文件已删除'})
            except Exception as e:
                return jsonify({'status': 'error', 'message': str(e)}), 500
        return jsonify({'status': 'error', 'message': '文件不存在'}), 404
    
    @app.route('/api/files/daily-list/<filename>', methods=['DELETE'])
    def delete_daily_list(filename):
        filepath = os.path.join(app.config['DAILY_LIST_FOLDER'], filename)
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
                return jsonify({'status': 'success', 'message': '文件已删除'})
            except Exception as e:
                return jsonify({'status': 'error', 'message': str(e)}), 500
        return jsonify({'status': 'error', 'message': '文件不存在'}), 404
    
    @app.route('/api/files/report/<filename>', methods=['DELETE'])
    def delete_report(filename):
        filepath = os.path.join(app.config['REPORTS_FOLDER'], filename)
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
                return jsonify({'status': 'success', 'message': '文件已删除'})
            except Exception as e:
                return jsonify({'status': 'error', 'message': str(e)}), 500
        return jsonify({'status': 'error', 'message': '文件不存在'}), 404
    
    @app.route('/api/download/template/<filename>')
    def download_template(filename):
        return send_from_directory(app.config['TEMPLATES_FOLDER'], filename, as_attachment=True)
    
    @app.route('/api/download/daily-list/<filename>')
    def download_daily_list(filename):
        return send_from_directory(app.config['DAILY_LIST_FOLDER'], filename, as_attachment=True)
    
    @app.route('/api/download/report/<filename>')
    def download_report(filename):
        return send_from_directory(app.config['REPORTS_FOLDER'], filename, as_attachment=True)
    
    @app.route('/api/filesystem/list', methods=['POST'])
    def list_filesystem():
        try:
            data = request.json
            path = data.get('path', '')
            
            if not path:
                import platform
                if platform.system() == 'Windows':
                    drives = []
                    for letter in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
                        drive_path = f'{letter}:\\'
                        if os.path.exists(drive_path):
                            drives.append({
                                'name': f'{letter}:',
                                'path': drive_path,
                                'type': 'drive'
                            })
                    return jsonify({'status': 'success', 'items': drives, 'current_path': ''})
                else:
                    path = '/'
            
            if not os.path.exists(path):
                return jsonify({'status': 'error', 'message': '路径不存在'}), 404
            
            items = []
            try:
                for item_name in os.listdir(path):
                    item_path = os.path.join(path, item_name)
                    if os.path.isdir(item_path):
                        items.append({
                            'name': item_name,
                            'path': item_path,
                            'type': 'directory'
                        })
                    elif item_name.endswith(('.xlsx', '.xls')):
                        items.append({
                            'name': item_name,
                            'path': item_path,
                            'type': 'excel',
                            'size': os.path.getsize(item_path)
                        })
            except PermissionError:
                return jsonify({'status': 'error', 'message': '权限不足'}), 403
            
            items.sort(key=lambda x: (0 if x['type'] == 'directory' else 1, x['name']))
            
            return jsonify({
                'status': 'success',
                'items': items,
                'current_path': path,
                'parent_path': os.path.dirname(path) if path and path != '/' and path != '\\' else None
            })
            
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/excel/analyze', methods=['POST'])
    def analyze_excel():
        try:
            data = request.json
            file_path = data.get('file_path')
            
            if not file_path:
                return jsonify({'status': 'error', 'message': '请提供文件路径'}), 400
            
            if not os.path.exists(file_path):
                return jsonify({'status': 'error', 'message': '文件不存在'}), 404
            
            result = excel_service.analyze_workbook(file_path)
            
            if result['success']:
                return jsonify({
                    'status': 'success',
                    'info': result['info']
                })
            else:
                return jsonify({
                    'status': 'error',
                    'message': result['error']
                }), 500
                
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/excel/suggest-mappings', methods=['POST'])
    def suggest_mappings():
        try:
            data = request.json
            template_path = data.get('template_path')
            daily_list_path = data.get('daily_list_path')
            
            if not template_path or not daily_list_path:
                return jsonify({'status': 'error', 'message': '请提供模板路径和清单路径'}), 400
            
            template_info = excel_service.analyze_workbook(template_path)
            daily_info = excel_service.analyze_workbook(daily_list_path)
            
            if not template_info['success']:
                return jsonify({'status': 'error', 'message': f'模板文件分析失败: {template_info["error"]}'}), 400
            
            if not daily_info['success']:
                return jsonify({'status': 'error', 'message': f'清单文件分析失败: {daily_info["error"]}'}), 400
            
            suggestions = excel_service.suggest_mappings(template_info['info'], daily_info['info'])
            
            return jsonify({
                'status': 'success',
                'suggestions': suggestions,
                'template_info': template_info['info'],
                'daily_info': daily_info['info']
            })
            
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/mappings', methods=['GET'])
    def get_saved_mappings():
        mappings = load_saved_mappings()
        return jsonify({'status': 'success', 'mappings': list(mappings.values())})
    
    @app.route('/api/mappings', methods=['POST'])
    def save_mapping():
        try:
            data = request.json
            mapping_name = data.get('name')
            mapping_config = data.get('config')
            
            if not mapping_name or not mapping_config:
                return jsonify({'status': 'error', 'message': '请提供映射名称和配置'}), 400
            
            mappings = load_saved_mappings()
            mapping_id = mapping_config.get('id', f'mapping_{int(datetime.now().timestamp())}')
            
            mappings[mapping_id] = {
                'id': mapping_id,
                'name': mapping_name,
                'config': mapping_config,
                'created_at': datetime.now().isoformat()
            }
            
            save_mappings(mappings)
            
            return jsonify({'status': 'success', 'message': '映射已保存', 'id': mapping_id})
            
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/mappings/<mapping_id>', methods=['DELETE'])
    def delete_mapping(mapping_id):
        try:
            mappings = load_saved_mappings()
            if mapping_id in mappings:
                del mappings[mapping_id]
                save_mappings(mappings)
                return jsonify({'status': 'success', 'message': '映射已删除'})
            else:
                return jsonify({'status': 'error', 'message': '映射不存在'}), 404
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/excel/process', methods=['POST'])
    def process_excel():
        try:
            data = request.json
            template_path = data.get('template_path')
            daily_list_paths = data.get('daily_list_paths', [])
            output_filename = data.get('output_filename')
            mappings = data.get('mappings', [])
            clear_existing = data.get('clear_existing_data', True)
            preserve_formulas = data.get('preserve_formulas', True)
            
            if not template_path:
                return jsonify({'status': 'error', 'message': '请提供模板路径'}), 400
            
            if not daily_list_paths:
                return jsonify({'status': 'error', 'message': '请提供至少一个清单文件'}), 400
            
            if not os.path.exists(template_path):
                return jsonify({'status': 'error', 'message': f'模板文件不存在: {template_path}'}), 400
            
            for daily_path in daily_list_paths:
                if not os.path.exists(daily_path):
                    return jsonify({'status': 'error', 'message': f'清单文件不存在: {daily_path}'}), 404
            
            if not output_filename:
                timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
                output_filename = f'report_{timestamp}.xlsx'
            
            output_path = os.path.join(app.config['REPORTS_FOLDER'], output_filename)
            
            config = ProcessingConfig()
            config.template_path = template_path
            config.daily_list_paths = daily_list_paths
            config.output_path = output_path
            config.clear_existing_data = clear_existing
            config.preserve_formulas = preserve_formulas
            
            if mappings:
                config.mappings = [DataMapping.from_dict(m) for m in mappings]
            
            if not config.mappings:
                first_daily = daily_list_paths[0] if daily_list_paths else None
                if first_daily:
                    template_info = excel_service.analyze_workbook(template_path)
                    daily_info = excel_service.analyze_workbook(first_daily)
                    
                    if template_info['success'] and daily_info['success']:
                        suggestions = excel_service.suggest_mappings(template_info['info'], daily_info['info'])
                        
                        if suggestions['sheet_mappings']:
                            for sheet_mapping in suggestions['sheet_mappings']:
                                mapping = DataMapping()
                                mapping.name = f"Auto_{sheet_mapping['template_sheet']}"
                                mapping.source_sheet = sheet_mapping['daily_sheet']
                                mapping.target_sheet = sheet_mapping['template_sheet']
                                
                                for col_match in sheet_mapping['column_matches']:
                                    if col_match['confidence'] > 0.3:
                                        from app.services.excel_service import MappingRule
                                        rule = MappingRule()
                                        rule.source_columns = [col_match['daily_header']]
                                        rule.target_column = col_match['template_header']
                                        rule.operation = 'direct'
                                        mapping.rules.append(rule)
                                
                                if mapping.rules:
                                    config.mappings.append(mapping)
            
            result = excel_service.process_with_config(config)
            
            if result['success']:
                return jsonify({
                    'status': 'success',
                    'message': f'数据更新成功，处理了 {result["records_processed"]} 条记录',
                    'output_file': output_filename,
                    'output_path': output_path,
                    'records_processed': result['records_processed'],
                    'files_merged': result.get('files_merged', 1)
                })
            else:
                return jsonify({
                    'status': 'error',
                    'message': result.get('error', '处理失败')
                }), 500
                
        except Exception as e:
            import traceback
            return jsonify({'status': 'error', 'message': str(e), 'traceback': traceback.format_exc()}), 500
    
    @app.route('/api/excel/find-latest', methods=['POST'])
    def find_latest_files():
        try:
            data = request.json
            template_dir = data.get('template_dir')
            daily_list_dir = data.get('daily_list_dir')
            
            result = {}
            
            if template_dir:
                if os.path.isfile(template_dir) and template_dir.endswith(('.xlsx', '.xls')):
                    result['template_file'] = template_dir
                elif os.path.isdir(template_dir):
                    template_file = find_latest_excel_in_dir(template_dir)
                    result['template_file'] = template_file
            
            if daily_list_dir:
                if os.path.isfile(daily_list_dir) and daily_list_dir.endswith(('.xlsx', '.xls')):
                    result['daily_list_files'] = [daily_list_dir]
                elif os.path.isdir(daily_list_dir):
                    daily_files = find_all_excel_in_dir(daily_list_dir)
                    result['daily_list_files'] = daily_files
                    latest_file = find_latest_excel_in_dir(daily_list_dir)
                    result['latest_daily_file'] = latest_file
            
            return jsonify({'status': 'success', 'data': result})
            
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/tasks', methods=['GET'])
    def get_tasks():
        tasks = scheduler_service.get_all_tasks()
        return jsonify({'tasks': tasks})
    
    @app.route('/api/tasks', methods=['POST'])
    def create_task():
        try:
            data = request.json
            task_name = data.get('task_name')
            template_path = data.get('template_path')
            daily_list_dir = data.get('daily_list_dir')
            schedule_config = data.get('schedule_config', {})
            output_dir = data.get('output_dir', app.config['REPORTS_FOLDER'])
            mappings = data.get('mappings', [])
            
            if not all([task_name, template_path, daily_list_dir]):
                return jsonify({'status': 'error', 'message': '必填参数缺失'}), 400
            
            schedule_type = schedule_config.get('type', 'daily')
            cron_expression = schedule_config.get('cron_expression')
            
            if schedule_type == 'daily':
                hour = schedule_config.get('hour', 9)
                minute = schedule_config.get('minute', 0)
                second = schedule_config.get('second', 0)
                cron_expression = f'{second} {minute} {hour} * * *'
            
            elif schedule_type == 'weekly':
                hour = schedule_config.get('hour', 9)
                minute = schedule_config.get('minute', 0)
                second = schedule_config.get('second', 0)
                day_of_week = schedule_config.get('day_of_week', '1-5')
                cron_expression = f'{second} {minute} {hour} * * {day_of_week}'
            
            elif schedule_type == 'monthly':
                hour = schedule_config.get('hour', 9)
                minute = schedule_config.get('minute', 0)
                second = schedule_config.get('second', 0)
                day = schedule_config.get('day', 1)
                cron_expression = f'{second} {minute} {hour} {day} * *'
            
            elif schedule_type == 'interval':
                interval_minutes = schedule_config.get('interval_minutes', 60)
                cron_expression = None
            
            task_id = scheduler_service.create_task(
                task_name=task_name,
                template_path=template_path,
                daily_list_dir=daily_list_dir,
                schedule_type=schedule_type,
                cron_expression=cron_expression,
                interval_minutes=schedule_config.get('interval_minutes'),
                output_dir=output_dir,
                mappings=mappings
            )
            
            return jsonify({
                'status': 'success',
                'message': '任务创建成功',
                'task_id': task_id
            })
            
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/tasks/<task_id>', methods=['PUT'])
    def update_task(task_id):
        try:
            data = request.json
            result = scheduler_service.update_task(task_id, data)
            
            if result:
                return jsonify({'status': 'success', 'message': '任务更新成功'})
            else:
                return jsonify({'status': 'error', 'message': '任务不存在'}), 404
                
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/tasks/<task_id>/pause', methods=['POST'])
    def pause_task(task_id):
        try:
            result = scheduler_service.pause_task(task_id)
            if result:
                return jsonify({'status': 'success', 'message': '任务已暂停'})
            else:
                return jsonify({'status': 'error', 'message': '任务不存在'}), 404
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/tasks/<task_id>/resume', methods=['POST'])
    def resume_task(task_id):
        try:
            result = scheduler_service.resume_task(task_id)
            if result:
                return jsonify({'status': 'success', 'message': '任务已恢复'})
            else:
                return jsonify({'status': 'error', 'message': '任务不存在'}), 404
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/tasks/<task_id>', methods=['DELETE'])
    def delete_task(task_id):
        try:
            result = scheduler_service.delete_task(task_id)
            if result:
                return jsonify({'status': 'success', 'message': '任务已删除'})
            else:
                return jsonify({'status': 'error', 'message': '任务不存在'}), 404
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    @app.route('/api/tasks/<task_id>/run', methods=['POST'])
    def run_task_now(task_id):
        try:
            result = scheduler_service.run_task_now(task_id)
            if result:
                return jsonify({'status': 'success', 'message': '任务已执行'})
            else:
                return jsonify({'status': 'error', 'message': '任务不存在'}), 404
        except Exception as e:
            return jsonify({'status': 'error', 'message': str(e)}), 500
    
    def allowed_file(filename):
        return '.' in filename and \
               filename.rsplit('.', 1)[1].lower() in app.config['ALLOWED_EXTENSIONS']
    
    def find_latest_excel_in_dir(directory: str):
        if not os.path.exists(directory):
            return None
        
        excel_files = []
        for f in os.listdir(directory):
            if f.endswith(('.xlsx', '.xls')):
                filepath = os.path.join(directory, f)
                excel_files.append((filepath, os.path.getmtime(filepath)))
        
        if not excel_files:
            return None
        
        excel_files.sort(key=lambda x: x[1], reverse=True)
        return excel_files[0][0]
    
    def find_all_excel_in_dir(directory: str):
        if not os.path.exists(directory):
            return []
        
        excel_files = []
        for f in os.listdir(directory):
            if f.endswith(('.xlsx', '.xls')):
                filepath = os.path.join(directory, f)
                excel_files.append({
                    'name': f,
                    'path': filepath,
                    'modified': os.path.getmtime(filepath),
                    'size': os.path.getsize(filepath)
                })
        
        excel_files.sort(key=lambda x: x['modified'], reverse=True)
        return excel_files
    
    app.excel_service = excel_service
    app.scheduler_service = scheduler_service
    
    return app
