import os
import re
from datetime import datetime
from typing import Dict, Any, List, Optional, Tuple
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter, column_index_from_string
import shutil


class MappingRule:
    def __init__(self):
        self.source_columns: List[str] = []
        self.target_column: str = ''
        self.operation: str = 'direct'
        self.condition: Optional[Dict] = None
        self.format: Optional[str] = None
        
    def to_dict(self) -> Dict:
        return {
            'source_columns': self.source_columns,
            'target_column': self.target_column,
            'operation': self.operation,
            'condition': self.condition,
            'format': self.format
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'MappingRule':
        rule = cls()
        rule.source_columns = data.get('source_columns', [])
        rule.target_column = data.get('target_column', '')
        rule.operation = data.get('operation', 'direct')
        rule.condition = data.get('condition')
        rule.format = data.get('format')
        return rule


class DataMapping:
    def __init__(self):
        self.name: str = ''
        self.rules: List[MappingRule] = []
        self.source_sheet: str = ''
        self.target_sheet: str = ''
        self.skip_rows: int = 1
        self.has_header: bool = True
        
    def to_dict(self) -> Dict:
        return {
            'name': self.name,
            'rules': [r.to_dict() for r in self.rules],
            'source_sheet': self.source_sheet,
            'target_sheet': self.target_sheet,
            'skip_rows': self.skip_rows,
            'has_header': self.has_header
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'DataMapping':
        mapping = cls()
        mapping.name = data.get('name', '')
        mapping.rules = [MappingRule.from_dict(r) for r in data.get('rules', [])]
        mapping.source_sheet = data.get('source_sheet', '')
        mapping.target_sheet = data.get('target_sheet', '')
        mapping.skip_rows = data.get('skip_rows', 1)
        mapping.has_header = data.get('has_header', True)
        return mapping


class ProcessingConfig:
    def __init__(self):
        self.template_path: str = ''
        self.daily_list_paths: List[str] = []
        self.output_path: str = ''
        self.mappings: List[DataMapping] = []
        self.merge_strategy: str = 'append'
        self.clear_existing_data: bool = True
        self.preserve_formulas: bool = True
        
    def to_dict(self) -> Dict:
        return {
            'template_path': self.template_path,
            'daily_list_paths': self.daily_list_paths,
            'output_path': self.output_path,
            'mappings': [m.to_dict() for m in self.mappings],
            'merge_strategy': self.merge_strategy,
            'clear_existing_data': self.clear_existing_data,
            'preserve_formulas': self.preserve_formulas
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'ProcessingConfig':
        config = cls()
        config.template_path = data.get('template_path', '')
        config.daily_list_paths = data.get('daily_list_paths', [])
        config.output_path = data.get('output_path', '')
        config.mappings = [DataMapping.from_dict(m) for m in data.get('mappings', [])]
        config.merge_strategy = data.get('merge_strategy', 'append')
        config.clear_existing_data = data.get('clear_existing_data', True)
        config.preserve_formulas = data.get('preserve_formulas', True)
        return config


class ExcelService:
    def __init__(self):
        pass
    
    def analyze_workbook(self, file_path: str) -> Dict[str, Any]:
        try:
            if not os.path.exists(file_path):
                return {'success': False, 'error': f'文件不存在: {file_path}'}
            
            wb = load_workbook(file_path, read_only=True, data_only=True)
            info = self._analyze_workbook_structure(wb)
            wb.close()
            
            return {'success': True, 'info': info}
            
        except Exception as e:
            import traceback
            return {'success': False, 'error': str(e), 'traceback': traceback.format_exc()}
    
    def _analyze_workbook_structure(self, wb) -> Dict[str, Any]:
        info = {
            'sheet_count': len(wb.sheetnames),
            'sheets': [],
            'file_name': os.path.basename(wb.path) if hasattr(wb, 'path') else ''
        }
        
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            sheet_info = {
                'name': sheet_name,
                'max_row': ws.max_row,
                'max_column': ws.max_column,
                'headers': [],
                'data_sample': [],
                'column_types': {}
            }
            
            if ws.max_row >= 1:
                for col in range(1, min(ws.max_column + 1, 100)):
                    cell_value = ws.cell(row=1, column=col).value
                    if cell_value is not None:
                        header_str = str(cell_value).strip()
                        sheet_info['headers'].append({
                            'column': get_column_letter(col),
                            'column_index': col,
                            'value': header_str,
                            'normalized': self._normalize_header(header_str)
                        })
            
            if ws.max_row >= 2:
                sample_rows = min(5, ws.max_row - 1)
                for row in range(2, 2 + sample_rows):
                    row_data = {}
                    for col in range(1, min(ws.max_column + 1, 50)):
                        cell = ws.cell(row=row, column=col)
                        col_letter = get_column_letter(col)
                        row_data[col_letter] = {
                            'value': cell.value,
                            'data_type': self._get_data_type(cell.value)
                        }
                        
                        if col_letter not in sheet_info['column_types']:
                            sheet_info['column_types'][col_letter] = set()
                        sheet_info['column_types'][col_letter].add(self._get_data_type(cell.value))
                    
                    sheet_info['data_sample'].append(row_data)
            
            for col, types in sheet_info['column_types'].items():
                sheet_info['column_types'][col] = list(types)
            
            info['sheets'].append(sheet_info)
        
        return info
    
    def _normalize_header(self, header: str) -> str:
        header = re.sub(r'[_\s\-]+', '', header.lower())
        header = re.sub(r'[\(\)\[\]（）【】]', '', header)
        return header
    
    def _get_data_type(self, value) -> str:
        if value is None:
            return 'null'
        elif isinstance(value, (int, float)):
            return 'number'
        elif isinstance(value, datetime):
            return 'datetime'
        else:
            return 'string'
    
    def suggest_mappings(self, 
                          template_info: Dict, 
                          daily_info: Dict) -> Dict[str, Any]:
        suggestions = {
            'sheet_mappings': [],
            'column_suggestions': [],
            'confidence': 'medium'
        }
        
        template_sheets = template_info.get('sheets', [])
        daily_sheets = daily_info.get('sheets', [])
        
        for template_sheet in template_sheets:
            for daily_sheet in daily_sheets:
                similarity = self._calculate_sheet_similarity(template_sheet, daily_sheet)
                if similarity > 0.2:
                    column_matches = self._find_column_matches(
                        template_sheet.get('headers', []),
                        daily_sheet.get('headers', [])
                    )
                    
                    suggestions['sheet_mappings'].append({
                        'template_sheet': template_sheet['name'],
                        'daily_sheet': daily_sheet['name'],
                        'similarity': similarity,
                        'column_matches': column_matches
                    })
        
        if len(suggestions['sheet_mappings']) > 0:
            suggestions['confidence'] = 'high'
        
        return suggestions
    
    def _calculate_sheet_similarity(self, sheet1: Dict, sheet2: Dict) -> float:
        headers1 = sheet1.get('headers', [])
        headers2 = sheet2.get('headers', [])
        
        if not headers1 or not headers2:
            return 0.0
        
        norm1 = set(h['normalized'] for h in headers1)
        norm2 = set(h['normalized'] for h in headers2)
        
        intersection = norm1 & norm2
        union = norm1 | norm2
        
        if not union:
            return 0.0
        
        return len(intersection) / len(union)
    
    def _find_column_matches(self, 
                              template_headers: List, 
                              daily_headers: List) -> List[Dict]:
        matches = []
        
        for t_header in template_headers:
            t_norm = t_header['normalized']
            t_value = t_header['value']
            
            best_match = None
            best_score = 0.0
            
            for d_header in daily_headers:
                d_norm = d_header['normalized']
                d_value = d_header['value']
                
                if t_norm == d_norm:
                    score = 1.0
                elif t_norm in d_norm or d_norm in t_norm:
                    score = 0.8
                else:
                    score = self._fuzzy_match(t_norm, d_norm)
                
                if score > best_score:
                    best_score = score
                    best_match = d_header
            
            if best_match and best_score > 0.3:
                matches.append({
                    'template_column': t_header['column'],
                    'template_header': t_value,
                    'daily_column': best_match['column'],
                    'daily_header': best_match['value'],
                    'confidence': best_score
                })
        
        return matches
    
    def _fuzzy_match(self, str1: str, str2: str) -> float:
        if not str1 or not str2:
            return 0.0
        
        len1, len2 = len(str1), len(str2)
        if len1 == 0 or len2 == 0:
            return 0.0
        
        common_chars = 0
        used = [False] * len2
        
        for i in range(len1):
            for j in range(len2):
                if not used[j] and str1[i] == str2[j]:
                    common_chars += 1
                    used[j] = True
                    break
        
        similarity = (2 * common_chars) / (len1 + len2)
        return similarity
    
    def process_with_config(self, config: ProcessingConfig) -> Dict[str, Any]:
        try:
            if not os.path.exists(config.template_path):
                return {'success': False, 'error': f'模板文件不存在: {config.template_path}'}
            
            for daily_path in config.daily_list_paths:
                if not os.path.exists(daily_path):
                    return {'success': False, 'error': f'清单文件不存在: {daily_path}'}
            
            output_dir = os.path.dirname(config.output_path)
            if output_dir and not os.path.exists(output_dir):
                os.makedirs(output_dir)
            
            shutil.copy2(config.template_path, config.output_path)
            
            template_wb = load_workbook(config.output_path)
            
            all_daily_data = []
            for daily_path in config.daily_list_paths:
                daily_wb = load_workbook(daily_path, data_only=True)
                daily_data = self._extract_daily_data_with_mapping(daily_wb, config)
                all_daily_data.extend(daily_data)
                daily_wb.close()
            
            self._apply_mappings_to_template(template_wb, all_daily_data, config)
            
            template_wb.save(config.output_path)
            template_wb.close()
            
            return {
                'success': True,
                'output_path': config.output_path,
                'records_processed': len(all_daily_data),
                'files_merged': len(config.daily_list_paths)
            }
            
        except Exception as e:
            import traceback
            return {'success': False, 'error': str(e), 'traceback': traceback.format_exc()}
    
    def _extract_daily_data_with_mapping(self, 
                                           daily_wb, 
                                           config: ProcessingConfig) -> List[Dict]:
        all_data = []
        
        for mapping in config.mappings:
            source_sheet_name = mapping.source_sheet
            
            if source_sheet_name and source_sheet_name in daily_wb.sheetnames:
                ws = daily_wb[source_sheet_name]
            else:
                if len(daily_wb.sheetnames) > 0:
                    ws = daily_wb[daily_wb.sheetnames[0]]
                else:
                    continue
            
            headers = {}
            start_row = 1
            
            if mapping.has_header:
                for col in range(1, ws.max_column + 1):
                    header_value = ws.cell(row=1, column=col).value
                    if header_value is not None:
                        header_str = str(header_value).strip()
                        headers[col] = {
                            'raw': header_str,
                            'normalized': self._normalize_header(header_str)
                        }
                start_row = 1 + mapping.skip_rows
            else:
                for col in range(1, ws.max_column + 1):
                    headers[col] = {
                        'raw': get_column_letter(col),
                        'normalized': self._normalize_header(get_column_letter(col))
                    }
                start_row = mapping.skip_rows + 1
            
            for row in range(start_row, ws.max_row + 1):
                row_has_data = False
                row_data = {
                    '_mapping_name': mapping.name,
                    '_sheet': ws.title,
                    '_row': row,
                    '_fields': {}
                }
                
                for rule in mapping.rules:
                    values = []
                    for src_col in rule.source_columns:
                        col_idx = self._find_column_index(src_col, headers, ws)
                        if col_idx:
                            value = ws.cell(row=row, column=col_idx).value
                            values.append(value)
                            if value is not None:
                                row_has_data = True
                    
                    if values:
                        processed_value = self._apply_operation(values, rule)
                        row_data['_fields'][rule.target_column] = processed_value
                
                if row_has_data:
                    all_data.append(row_data)
        
        return all_data
    
    def _find_column_index(self, 
                            col_identifier: str, 
                            headers: Dict, 
                            ws) -> Optional[int]:
        if col_identifier.isalpha() or (col_identifier[0].isalpha() and col_identifier[1:].isdigit()):
            try:
                return column_index_from_string(col_identifier.upper())
            except:
                pass
        
        normalized_identifier = self._normalize_header(col_identifier)
        for col_idx, header_info in headers.items():
            if normalized_identifier == header_info['normalized']:
                return col_idx
        
        for col_idx, header_info in headers.items():
            if col_identifier in header_info['raw'] or header_info['raw'] in col_identifier:
                return col_idx
        
        return None
    
    def _apply_operation(self, values: List, rule: MappingRule):
        if len(values) == 0:
            return None
        
        operation = rule.operation
        
        if operation == 'direct':
            return values[0] if values else None
        
        elif operation == 'concat':
            separator = rule.condition.get('separator', '') if rule.condition else ''
            str_values = [str(v) if v is not None else '' for v in values]
            result = separator.join(str_values)
            
            if rule.format:
                try:
                    result = rule.format.format(*values)
                except:
                    pass
            return result
        
        elif operation == 'sum':
            try:
                return sum(float(v) for v in values if v is not None)
            except:
                return None
        
        elif operation == 'first_non_empty':
            for v in values:
                if v is not None and str(v).strip() != '':
                    return v
            return None
        
        elif operation == 'format_date':
            try:
                if len(values) > 0 and values[0] is not None:
                    if isinstance(values[0], datetime):
                        date_value = values[0]
                    else:
                        date_str = str(values[0])
                        for fmt in ['%Y-%m-%d', '%Y/%m/%d', '%m-%d-%Y', '%m/%d/%Y']:
                            try:
                                date_value = datetime.strptime(date_str, fmt)
                                break
                            except:
                                continue
                        else:
                            return values[0]
                    
                    output_fmt = rule.condition.get('format', '%Y-%m-%d') if rule.condition else '%Y-%m-%d'
                    return date_value.strftime(output_fmt)
            except:
                return values[0] if values else None
        
        elif operation == 'condition':
            if rule.condition:
                condition_type = rule.condition.get('type', '')
                if condition_type == 'if_empty':
                    default_value = rule.condition.get('default', '')
                    if values and (values[0] is None or str(values[0]).strip() == ''):
                        return default_value
                    return values[0] if values else None
        
        return values[0] if values else None
    
    def _apply_mappings_to_template(self, 
                                     template_wb, 
                                     all_data: List[Dict], 
                                     config: ProcessingConfig):
        for mapping in config.mappings:
            target_sheet_name = mapping.target_sheet
            
            if target_sheet_name and target_sheet_name in template_wb.sheetnames:
                target_ws = template_wb[target_sheet_name]
            else:
                if len(template_wb.sheetnames) > 0:
                    target_ws = template_wb[template_wb.sheetnames[0]]
                else:
                    continue
            
            mapping_data = [d for d in all_data if d.get('_mapping_name') == mapping.name]
            
            if not mapping_data:
                continue
            
            target_headers = {}
            for col in range(1, target_ws.max_column + 1):
                header_value = target_ws.cell(row=1, column=col).value
                if header_value is not None:
                    header_str = str(header_value).strip()
                    target_headers[header_str] = col
                    target_headers[self._normalize_header(header_str)] = col
            
            if config.clear_existing_data:
                existing_rows = []
                for row in range(2, target_ws.max_row + 1):
                    row_has_data = False
                    for col in range(1, target_ws.max_column + 1):
                        if target_ws.cell(row=row, column=col).value is not None:
                            if not (config.preserve_formulas and 
                                    target_ws.cell(row=row, column=col).data_type == 'f'):
                                row_has_data = True
                                break
                    if row_has_data:
                        existing_rows.append(row)
                
                if existing_rows:
                    first_data_row = existing_rows[0]
                    last_data_row = existing_rows[-1]
                    
                    for row in range(first_data_row, last_data_row + 1):
                        for col in range(1, target_ws.max_column + 1):
                            if config.preserve_formulas:
                                if target_ws.cell(row=row, column=col).data_type != 'f':
                                    target_ws.cell(row=row, column=col).value = None
                            else:
                                target_ws.cell(row=row, column=col).value = None
            
            first_empty_row = 2
            for row in range(2, target_ws.max_row + 2):
                row_is_empty = True
                for col in range(1, target_ws.max_column + 1):
                    if target_ws.cell(row=row, column=col).value is not None:
                        row_is_empty = False
                        break
                if row_is_empty:
                    first_empty_row = row
                    break
            
            for data_idx, data in enumerate(mapping_data):
                target_row = first_empty_row + data_idx
                fields = data.get('_fields', {})
                
                for target_col_name, value in fields.items():
                    col_idx = None
                    
                    if target_col_name.isalpha() or (target_col_name[0].isalpha() and target_col_name[1:].isdigit()):
                        try:
                            col_idx = column_index_from_string(target_col_name.upper())
                        except:
                            pass
                    
                    if col_idx is None:
                        normalized = self._normalize_header(target_col_name)
                        if normalized in target_headers:
                            col_idx = target_headers[normalized]
                        elif target_col_name in target_headers:
                            col_idx = target_headers[target_col_name]
                    
                    if col_idx is None:
                        max_col = target_ws.max_column
                        col_idx = max_col + 1
                        target_ws.cell(row=1, column=col_idx).value = target_col_name
                        target_headers[target_col_name] = col_idx
                        target_headers[self._normalize_header(target_col_name)] = col_idx
                    
                    target_ws.cell(row=target_row, column=col_idx).value = value
    
    def process_single(self,
                       template_path: str,
                       daily_list_path: str,
                       output_path: str,
                       mappings: List[Dict] = None) -> Dict[str, Any]:
        
        config = ProcessingConfig()
        config.template_path = template_path
        config.daily_list_paths = [daily_list_path]
        config.output_path = output_path
        
        if mappings:
            config.mappings = [DataMapping.from_dict(m) for m in mappings]
        
        if not config.mappings:
            template_info = self.analyze_workbook(template_path)
            daily_info = self.analyze_workbook(daily_list_path)
            
            if template_info['success'] and daily_info['success']:
                suggestions = self.suggest_mappings(template_info['info'], daily_info['info'])
                
                if suggestions['sheet_mappings']:
                    for sheet_mapping in suggestions['sheet_mappings']:
                        mapping = DataMapping()
                        mapping.name = f"Auto_{sheet_mapping['template_sheet']}"
                        mapping.source_sheet = sheet_mapping['daily_sheet']
                        mapping.target_sheet = sheet_mapping['template_sheet']
                        
                        for col_match in sheet_mapping['column_matches']:
                            if col_match['confidence'] > 0.5:
                                rule = MappingRule()
                                rule.source_columns = [col_match['daily_header']]
                                rule.target_column = col_match['template_header']
                                rule.operation = 'direct'
                                mapping.rules.append(rule)
                        
                        if mapping.rules:
                            config.mappings.append(mapping)
        
        if not config.mappings:
            mapping = DataMapping()
            mapping.name = "Default"
            mapping.source_sheet = ''
            mapping.target_sheet = ''
            config.mappings.append(mapping)
        
        return self.process_with_config(config)
