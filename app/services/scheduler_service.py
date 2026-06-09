import os
import json
import uuid
from datetime import datetime
from typing import Dict, Any, List, Optional
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
import threading


class SchedulerService:
    def __init__(self):
        self.scheduler = BackgroundScheduler()
        self.scheduler.start()
        self.tasks: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.Lock()
        self._tasks_file = os.path.join(
            os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
            'tasks.json'
        )
        self._load_tasks()
    
    def _load_tasks(self):
        if os.path.exists(self._tasks_file):
            try:
                with open(self._tasks_file, 'r', encoding='utf-8') as f:
                    saved_tasks = json.load(f)
                    for task_id, task_data in saved_tasks.items():
                        self.tasks[task_id] = task_data
                        if task_data.get('status') == 'running':
                            self._schedule_task(task_id)
            except Exception as e:
                print(f'加载任务失败: {e}')
    
    def _save_tasks(self):
        try:
            with open(self._tasks_file, 'w', encoding='utf-8') as f:
                json.dump(self.tasks, f, ensure_ascii=False, default=str)
        except Exception as e:
            print(f'保存任务失败: {e}')
    
    def create_task(self, 
                    task_name: str,
                    template_path: str,
                    daily_list_dir: str,
                    schedule_type: str,
                    cron_expression: str = None,
                    interval_minutes: int = None,
                    output_dir: str = None,
                    mappings: List[Dict] = None,
                    schedule_config: Dict = None) -> str:
        
        with self._lock:
            task_id = str(uuid.uuid4())
            
            task = {
                'id': task_id,
                'name': task_name,
                'template_path': template_path,
'daily_list_dir': daily_list_dir,
                'schedule_type': schedule_type,
                'cron_expression': cron_expression,
                'interval_minutes': interval_minutes,
                'output_dir': output_dir,
                'mappings': mappings or [],
                'schedule_config': schedule_config or {},
                'status': 'paused',
                'created_at': datetime.now().isoformat(),
                'last_run': None,
                'next_run': None
            }
            
            self.tasks[task_id] = task
            self._save_tasks()
            
            return task_id
    
    def _schedule_task(self, task_id: str):
        if task_id not in self.tasks:
            return False
        
        task = self.tasks[task_id]
        
        if task_id in [j.id for j in self.scheduler.get_jobs()]:
            self.scheduler.remove_job(task_id)
        
        trigger = self._create_trigger(task)
        if not trigger:
            return False
        
        self.scheduler.add_job(
            self._execute_task,
            trigger=trigger,
            id=task_id,
            args=[task_id],
            name=task['name'],
            replace_existing=True
        )
        
        job = self.scheduler.get_job(task_id)
        if job:
            task['next_run'] = job.next_run_time.isoformat() if job.next_run_time else None
        
        task['status'] = 'running'
        self._save_tasks()
        
        return True
    
    def _create_trigger(self, task: Dict[str, Any]):
        schedule_type = task.get('schedule_type', 'daily')
        schedule_config = task.get('schedule_config', {})
        
        if schedule_type == 'daily':
            hour = schedule_config.get('hour', 9)
            minute = schedule_config.get('minute', 0)
            second = schedule_config.get('second', 0)
            return CronTrigger(hour=hour, minute=minute, second=second)
        
        elif schedule_type == 'weekly':
            hour = schedule_config.get('hour', 9)
            minute = schedule_config.get('minute', 0)
            second = schedule_config.get('second', 0)
            day_of_week = schedule_config.get('day_of_week', '1-5')
            return CronTrigger(
                day_of_week=day_of_week,
                hour=hour, minute=minute, second=second
            )
        
        elif schedule_type == 'monthly':
            hour = schedule_config.get('hour', 9)
            minute = schedule_config.get('minute', 0)
            second = schedule_config.get('second', 0)
            day = schedule_config.get('day', 1)
            return CronTrigger(
                day=day,
                hour=hour, minute=minute, second=second
            )
        
        elif schedule_type == 'interval':
            interval_minutes = schedule_config.get('interval_minutes', 60)
            return IntervalTrigger(minutes=interval_minutes)
        
        elif schedule_type == 'cron':
            cron_expression = task.get('cron_expression', '')
            if cron_expression:
                try:
                    parts = cron_expression.split()
                    if len(parts) == 5:
                        minute, hour, day, month, day_of_week = parts
                        return CronTrigger(
                            minute=minute,
                            hour=hour,
                            day=day,
                            month=month,
                            day_of_week=day_of_week
                        )
                    elif len(parts) == 6:
                        second, minute, hour, day, month, day_of_week = parts
                        return CronTrigger(
                            second=second,
                            minute=minute,
                            hour=hour,
                            day=day,
                            month=month,
                            day_of_week=day_of_week
                        )
                except Exception as e:
                    print(f'Cron表达式解析失败: {e}')
            return None
        
        return None
    
    def _execute_task(self, task_id: str):
        with self._lock:
            if task_id not in self.tasks:
                return
            
            task = self.tasks[task_id]
            task['last_run'] = datetime.now().isoformat()
            
            job = self.scheduler.get_job(task_id)
            if job:
                task['next_run'] = job.next_run_time.isoformat() if job.next_run_time else None
            
            self._save_tasks()
        
        try:
            template_path = task['template_path']
            daily_list_dir = task['daily_list_dir']
            output_dir = task.get('output_dir')
            mappings = task.get('mappings', [])
            
            if not os.path.exists(template_path):
                task['last_error'] = f'模板文件不存在: {template_path}'
                self._save_tasks()
                return
            
            daily_list_files = []
            if os.path.isfile(daily_list_dir):
                if daily_list_dir.endswith(('.xlsx', '.xls')):
                    daily_list_files = [daily_list_dir]
            elif os.path.isdir(daily_list_dir):
                daily_list_files = self._find_all_excel_files(daily_list_dir)
            
            if not daily_list_files:
                task['last_error'] = f'在 {daily_list_dir} 中未找到Excel文件'
                self._save_tasks()
                return
            
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
            filename = f'report_{timestamp}.xlsx'
            
            if output_dir:
                if not os.path.exists(output_dir):
                    os.makedirs(output_dir)
                output_path = os.path.join(output_dir, filename)
            else:
                base_dir = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
                reports_dir = os.path.join(base_dir, 'reports')
                if not os.path.exists(reports_dir):
                    os.makedirs(reports_dir)
                output_path = os.path.join(reports_dir, filename)
            
            from app.services.excel_service import ExcelService, ProcessingConfig, DataMapping
            excel_service = ExcelService()
            
            config = ProcessingConfig()
            config.template_path = template_path
            config.daily_list_paths = daily_list_files
            config.output_path = output_path
            
            if mappings:
                config.mappings = [DataMapping.from_dict(m) for m in mappings]
            
            result = excel_service.process_with_config(config)
            
            if result['success']:
                task['last_success'] = datetime.now().isoformat()
                task['last_output'] = output_path
                task['records_processed'] = result.get('records_processed', 0)
                task['files_merged'] = result.get('files_merged', len(daily_list_files))
                task.pop('last_error', None)
            else:
                task['last_error'] = result.get('error', '处理失败')
            
            self._save_tasks()
            
        except Exception as e:
            task['last_error'] = str(e)
            self._save_tasks()
    
    def _find_all_excel_files(self, directory: str) -> List[str]:
        if not os.path.exists(directory):
            return []
        
        excel_files = []
        for f in os.listdir(directory):
            if f.endswith(('.xlsx', '.xls')):
                filepath = os.path.join(directory, f)
                excel_files.append(filepath)
        
        excel_files.sort(key=lambda x: os.path.getmtime(x), reverse=True)
        return excel_files
    
    def update_task(self, task_id: str, updates: Dict[str, Any]) -> bool:
        with self._lock:
            if task_id not in self.tasks:
                return False
            
            task = self.tasks[task_id]
            
            for key, value in updates.items():
                if key in ['name', 'template_path', 'daily_list_dir', 
                          'schedule_type', 'cron_expression', 'interval_minutes',
                          'output_dir', 'mappings', 'schedule_config']:
                    task[key] = value
            
            self._save_tasks()
            
            if task.get('status') == 'running':
                self._unschedule_task(task_id)
                self._schedule_task(task_id)
            
            return True
    
    def pause_task(self, task_id: str) -> bool:
        with self._lock:
            if task_id not in self.tasks:
                return False
            
            task = self.tasks[task_id]
            
            self._unschedule_task(task_id)
            task['status'] = 'paused'
            self._save_tasks()
            
            return True
    
    def resume_task(self, task_id: str) -> bool:
        with self._lock:
            if task_id not in self.tasks:
                return False
            
            return self._schedule_task(task_id)
    
    def delete_task(self, task_id: str) -> bool:
        with self._lock:
            if task_id not in self.tasks:
                return False
            
            self._unschedule_task(task_id)
            del self.tasks[task_id]
            self._save_tasks()
            
            return True
    
    def _unschedule_task(self, task_id: str):
        if task_id in [j.id for j in self.scheduler.get_jobs()]:
            self.scheduler.remove_job(task_id)
    
    def run_task_now(self, task_id: str) -> bool:
        with self._lock:
            if task_id not in self.tasks:
                return False
            
            thread = threading.Thread(
                target=self._execute_task,
                args=[task_id],
                daemon=True
            )
            thread.start()
            
            return True
    
    def get_all_tasks(self) -> List[Dict[str, Any]]:
        with self._lock:
            result = []
            for task_id, task in self.tasks.items():
                job = self.scheduler.get_job(task_id)
                if job:
                    task['next_run'] = job.next_run_time.isoformat() if job.next_run_time else None
                
                result.append(task.copy())
            
            return result
    
    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            if task_id not in self.tasks:
                return None
            
            task = self.tasks[task_id].copy()
            job = self.scheduler.get_job(task_id)
            if job:
                task['next_run'] = job.next_run_time.isoformat() if job.next_run_time else None
            
            return task
    
    def shutdown(self):
        self.scheduler.shutdown(wait=False)
