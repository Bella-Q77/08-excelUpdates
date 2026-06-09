const API_BASE = '';

let currentStep = 1;

let appState = {
    template: {
        type: null,
        path: null,
        name: null,
        info: null
    },
    dailyFiles: [],
    mappings: [],
    currentSourceSheet: null,
    currentTargetSheet: null,
    mappingRules: [],
    selectedFilesForBrowser: [],
    browserMode: null,
    browserCurrentPath: null,
    editingRuleIndex: null,
    ruleSelectedSources: [],
    sourceFileInfo: null,
    targetFileInfo: null
};

async function analyzeExcelFile(filePath) {
    try {
        const response = await fetch(`${API_BASE}/api/excel/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_path: filePath })
        });
        const data = await response.json();
        if (data.status === 'success') {
            return data.info;
        }
        return null;
    } catch (error) {
        console.error('分析Excel文件失败:', error);
        return null;
    }
}

async function validateTemplatePathWithPath(path) {
    if (!path) {
        showNotification('请输入文件路径', 'error');
        return;
    }
    
    try {
        const fileInfo = await analyzeExcelFile(path);
        
        if (fileInfo) {
            showNotification('路径验证成功', 'success');
            appState.template = {
                type: 'path',
                path: path,
                name: path.split(/[\\\/]/).pop(),
                info: fileInfo
            };
            renderSelectedFiles();
            updateStepNextButton();
        } else {
            showNotification('文件验证失败，请检查文件路径是否正确', 'error');
        }
    } catch (error) {
        showNotification('验证失败: ' + error.message, 'error');
    }
}

document.addEventListener('DOMContentLoaded', function() {
    initSteps();
    initDragDrop();
    initFileInputs();
    initPreview();
    loadSavedMappings();
    refreshTasks();
});

function initSteps() {
    const stepIndicators = document.querySelectorAll('.step-indicator');
    stepIndicators.forEach(indicator => {
        indicator.addEventListener('click', function() {
            const step = parseInt(this.dataset.step);
            goToStep(step);
        });
    });
}

function initDragDrop() {
    const areas = [
        { id: 'template-upload-area', type: 'template' },
        { id: 'daily-upload-area', type: 'daily' }
    ];
    
    areas.forEach(({ id, type }) => {
        const area = document.getElementById(id);
        if (!area) return;
        
        area.addEventListener('dragover', function(e) {
            e.preventDefault();
            this.classList.add('drag-over');
        });
        
        area.addEventListener('dragleave', function(e) {
            e.preventDefault();
            this.classList.remove('drag-over');
        });
        
        area.addEventListener('drop', function(e) {
            e.preventDefault();
            this.classList.remove('drag-over');
            
            const files = e.dataTransfer.files;
            if (files.length > 0) {
                handleFiles(files, type);
            }
        });
        
        area.addEventListener('click', function(e) {
            if (e.target.tagName === 'BUTTON') return;
            const inputId = type === 'template' ? 'template-file-input' : 'daily-file-input';
            document.getElementById(inputId).click();
        });
    });
}

function initFileInputs() {
    const templateInput = document.getElementById('template-file-input');
    const dailyInput = document.getElementById('daily-file-input');
    
    if (templateInput) {
        templateInput.addEventListener('change', function() {
            if (this.files.length > 0) {
                handleFiles(this.files, 'template');
            }
        });
    }
    
    if (dailyInput) {
        dailyInput.addEventListener('change', function() {
            if (this.files.length > 0) {
                handleFiles(this.files, 'daily');
            }
        });
    }
}

function initPreview() {
    showPreview('template');
}

function handleFiles(files, type) {
    if (type === 'template') {
        if (files.length > 1) {
            showNotification('模板文件只能选择一个', 'error');
            return;
        }
        const file = files[0];
        if (!file.name.match(/\.(xlsx|xls)$/i)) {
            showNotification('请上传Excel文件', 'error');
            return;
        }
        uploadFile(file, type);
    } else {
        const validFiles = Array.from(files).filter(f => f.name.match(/\.(xlsx|xls)$/i));
        if (validFiles.length === 0) {
            showNotification('请上传Excel文件', 'error');
            return;
        }
        validFiles.forEach(file => uploadFile(file, type));
    }
}

async function uploadFile(file, type) {
    const formData = new FormData();
    formData.append('files', file);
    
    const endpoint = type === 'template' ? '/api/upload/template' : '/api/upload/daily-list';
    
    try {
        showNotification(`正在上传 ${file.name}...`, 'info');
        
        const response = await fetch(`${API_BASE}${endpoint}`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification(`${file.name} 上传成功`, 'success');
            
            const response2 = await fetch(`${API_BASE}/api/files/${type === 'template' ? 'templates' : 'daily-list'}`);
            const data2 = await response2.json();
            
            const items = type === 'template' ? data2.templates : data2.daily_list;
            const item = items.find(i => i.name === file.name);
            
            if (item) {
                const fileInfo = await analyzeExcelFile(item.full_path);
                
                if (type === 'template') {
                    appState.template = {
                        type: 'upload',
                        path: item.full_path,
                        name: item.name,
                        info: fileInfo
                    };
                } else {
                    appState.dailyFiles.push({
                        type: 'upload',
                        path: item.full_path,
                        name: item.name,
                        info: fileInfo
                    });
                }
                
                renderSelectedFiles();
                updateStepNextButton();
            }
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('上传失败: ' + error.message, 'error');
    }
}

function renderSelectedFiles() {
    const templateList = document.getElementById('template-selected');
    const dailyList = document.getElementById('daily-selected');
    
    if (templateList) {
        if (appState.template.path) {
            templateList.innerHTML = `
                <div class="file-item">
                    <div class="file-info">
                        <div class="file-name">${appState.template.name}</div>
                        <div class="file-meta">${appState.template.path}</div>
                    </div>
                    <div class="file-actions">
                        <button class="btn-secondary" onclick="previewFile('template')">预览</button>
                        <button class="btn-danger" onclick="removeTemplate()">删除</button>
                    </div>
                </div>
            `;
        } else {
            templateList.innerHTML = '<div class="empty-hint">尚未选择模板文件</div>';
        }
    }
    
    if (dailyList) {
        if (appState.dailyFiles.length > 0) {
            let html = '';
            appState.dailyFiles.forEach((file, index) => {
                html += `
                    <div class="file-item">
                        <div class="file-info">
                            <div class="file-name">${file.name}</div>
                            <div class="file-meta">${file.path}</div>
                        </div>
                        <div class="file-actions">
                            <button class="btn-secondary" onclick="previewDailyFile(${index})">预览</button>
                            <button class="btn-danger" onclick="removeDailyFile(${index})">删除</button>
                        </div>
                    </div>
                `;
            });
            dailyList.innerHTML = html;
        } else {
            dailyList.innerHTML = '<div class="empty-hint">尚未选择清单文件</div>';
        }
    }
}

function removeTemplate() {
    appState.template = {
        type: null,
        path: null,
        name: null,
        info: null
    };
    document.getElementById('template-path-input').value = '';
    renderSelectedFiles();
    updateStepNextButton();
}

function removeDailyFile(index) {
    appState.dailyFiles.splice(index, 1);
    renderSelectedFiles();
    updateStepNextButton();
}

function updateStepNextButton() {
    const step1Next = document.getElementById('step1-next');
    if (step1Next) {
        const hasTemplate = appState.template.path !== null;
        const hasDaily = appState.dailyFiles.length > 0;
        step1Next.disabled = !(hasTemplate && hasDaily);
    }
}

async function validateTemplatePath() {
    const pathInput = document.getElementById('template-path-input');
    const path = pathInput.value.trim();
    
    if (!path) {
        showNotification('请输入文件路径', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/api/excel/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_path: path })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification('路径验证成功', 'success');
            appState.template = {
                type: 'path',
                path: path,
                name: path.split(/[\\\/]/).pop(),
                info: data.info
            };
            renderSelectedFiles();
            updateStepNextButton();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('验证失败: ' + error.message, 'error');
    }
}

async function validateDailyPath() {
    const pathInput = document.getElementById('daily-path-input');
    const path = pathInput.value.trim();
    
    if (!path) {
        showNotification('请输入文件或目录路径', 'error');
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/api/excel/find-latest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ daily_list_dir: path })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            const files = data.data.daily_list_files || [];
            
            if (files.length > 0) {
                files.forEach(file => {
                    if (!appState.dailyFiles.some(f => f.path === file.path)) {
                        appState.dailyFiles.push({
                            type: 'path',
                            path: file.path,
                            name: file.name
                        });
                    }
                });
                showNotification(`找到 ${files.length} 个文件`, 'success');
                renderSelectedFiles();
                updateStepNextButton();
            } else {
                const analyzeResponse = await fetch(`${API_BASE}/api/excel/analyze`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ file_path: path })
                });
                
                const analyzeData = await analyzeResponse.json();
                
                if (analyzeData.status === 'success') {
                    if (!appState.dailyFiles.some(f => f.path === path)) {
                        appState.dailyFiles.push({
                            type: 'path',
                            path: path,
                            name: path.split(/[\\\/]/).pop()
                        });
                    }
                    showNotification('路径验证成功', 'success');
                    renderSelectedFiles();
                    updateStepNextButton();
                } else {
                    showNotification('未找到有效的Excel文件', 'error');
                }
            }
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('验证失败: ' + error.message, 'error');
    }
}

function goToStep(step) {
    if (step < 1 || step > 4) return;
    
    if (step > currentStep) {
        if (currentStep === 1) {
            if (!appState.template.path || appState.dailyFiles.length === 0) {
                showNotification('请先选择模板和清单文件', 'error');
                return;
            }
        }
    }
    
    currentStep = step;
    
    document.querySelectorAll('.step-indicator').forEach((indicator, index) => {
        if (index + 1 < step) {
            indicator.classList.add('active');
        } else if (index + 1 === step) {
            indicator.classList.add('active');
        } else {
            indicator.classList.remove('active');
        }
    });
    
    document.querySelectorAll('.step-content').forEach(content => {
        content.classList.remove('active');
    });
    document.getElementById(`step${step}`).classList.add('active');
    
    if (step === 2) {
        initStep2();
    } else if (step === 3) {
        initStep3();
    } else if (step === 4) {
        initStep4();
    }
}

async function initStep2() {
    showNotification('正在分析文件结构...', 'info');
    
    try {
        if (!appState.template.info && appState.template.path) {
            const fileInfo = await analyzeExcelFile(appState.template.path);
            if (fileInfo) {
                appState.template.info = fileInfo;
            }
        }
        
        for (let i = 0; i < appState.dailyFiles.length; i++) {
            if (!appState.dailyFiles[i].info) {
                const fileInfo = await analyzeExcelFile(appState.dailyFiles[i].path);
                if (fileInfo) {
                    appState.dailyFiles[i].info = fileInfo;
                }
            }
        }
        
        updateSheetSelects();
        initStep2Enhanced();
        renderPreview('template');
        renderPreview('daily');
        
        showNotification('文件分析完成', 'success');
        
    } catch (error) {
        showErrorDialog(error.message);
    }
}

function updateSheetSelects() {
    const targetSelect = document.getElementById('target-sheet-select');
    
    updateSourceSheetSelect();
    
    if (targetSelect && appState.template.info) {
        const sheets = appState.template.info.sheets;
        targetSelect.innerHTML = '<option value="">-- 选择目标工作表 --</option>';
        sheets.forEach(sheet => {
            targetSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
        
        if (sheets.length > 0) {
            targetSelect.value = sheets[0].name;
            appState.currentTargetSheet = sheets[0].name;
        }
    }
    
    updateColumnSelects();
}

function updateColumnSelects() {
    const sourceColSelect = document.getElementById('source-column-select');
    const targetColSelect = document.getElementById('target-column-select');
    
    if (sourceColSelect && appState.selectedSourceFiles && appState.selectedSourceFiles.length > 0) {
        const firstSelectedIndex = appState.selectedSourceFiles[0];
        const file = appState.dailyFiles[firstSelectedIndex];
        
        if (file && file.info) {
            const currentSheet = file.info.sheets.find(s => s.name === appState.currentSourceSheet);
            
            if (currentSheet) {
                sourceColSelect.innerHTML = '<option value="">-- 选择源列 --</option>';
                currentSheet.headers.forEach(header => {
                    sourceColSelect.innerHTML += `<option value="${header.value}">${header.column} - ${header.value}</option>`;
                });
            } else {
                sourceColSelect.innerHTML = '<option value="">-- 请先选择工作表 --</option>';
            }
        } else {
            sourceColSelect.innerHTML = '<option value="">-- 文件分析中... --</option>';
        }
    } else if (sourceColSelect) {
        sourceColSelect.innerHTML = '<option value="">-- 请先选择清单文件 --</option>';
    }
    
    if (targetColSelect && appState.template.info) {
        const templateInfo = appState.template.info;
        const currentSheet = templateInfo.sheets.find(s => s.name === appState.currentTargetSheet);
        
        if (currentSheet) {
            targetColSelect.innerHTML = '<option value="">-- 选择目标列 --</option>';
            currentSheet.headers.forEach(header => {
                targetColSelect.innerHTML += `<option value="${header.value}">${header.column} - ${header.value}</option>`;
            });
        }
    }
}

function changeSourceSheet() {
    const select = document.getElementById('source-sheet-select');
    appState.currentSourceSheet = select.value;
    updateColumnSelects();
    renderPreview('daily');
}

function changeTargetSheet() {
    const select = document.getElementById('target-sheet-select');
    appState.currentTargetSheet = select.value;
    updateColumnSelects();
    renderPreview('template');
}

function showPreview(type) {
    document.querySelectorAll('.preview-tab').forEach(tab => {
        tab.classList.remove('active');
    });
    
    try {
        if (event && event.target && event.target.classList) {
            event.target.classList.add('active');
        } else {
            const defaultTab = document.querySelector('.preview-tab[data-type="' + type + '"]');
            if (defaultTab) {
                defaultTab.classList.add('active');
            }
        }
    } catch (e) {
        const defaultTab = document.querySelector('.preview-tab[data-type="' + type + '"]');
        if (defaultTab) {
            defaultTab.classList.add('active');
        }
    }
    
    renderPreview(type);
}

function renderPreview(type) {
    const previewContent = document.getElementById('preview-content');
    if (!previewContent) return;
    
    let info = null;
    let currentSheetName = null;
    let fileName = null;
    
    if (type === 'template' && appState.template.info) {
        info = appState.template.info;
        currentSheetName = appState.currentTargetSheet;
        fileName = appState.template.name;
    } else if (type === 'daily') {
        let fileIndex;
        if (appState.currentSelectedFileIndex !== undefined && appState.currentSelectedFileIndex !== null) {
            fileIndex = appState.currentSelectedFileIndex;
        } else if (appState.selectedSourceFiles && appState.selectedSourceFiles.length > 0) {
            fileIndex = appState.selectedSourceFiles[0];
        } else if (appState.dailyFiles.length > 0) {
            fileIndex = 0;
        }
        
        if (fileIndex !== undefined && appState.dailyFiles[fileIndex] && appState.dailyFiles[fileIndex].info) {
            const file = appState.dailyFiles[fileIndex];
            info = file.info;
            currentSheetName = appState.currentSourceSheet;
            fileName = file.name;
        }
    }
    
    if (!info) {
        previewContent.innerHTML = '<div class="empty-preview">选择文件后将显示预览</div>';
        return;
    }
    
    const sheet = info.sheets.find(s => s.name === currentSheetName);
    if (!sheet) {
        previewContent.innerHTML = '<div class="empty-preview">选择工作表后将显示预览</div>';
        return;
    }
    
    let html = `<div style="padding: 10px; font-size: 0.85rem; color: #6c757d; border-bottom: 1px solid #dee2e6;">
        工作表: ${sheet.name} | 共 ${sheet.max_row} 行, ${sheet.max_column} 列
    </div>`;
    
    if (sheet.data_sample && sheet.data_sample.length > 0) {
        html += '<table class="preview-table"><thead><tr>';
        
        if (sheet.headers && sheet.headers.length > 0) {
            sheet.headers.forEach(h => {
                html += `<th>${h.value}</th>`;
            });
        } else {
            const firstRow = sheet.data_sample[0];
            Object.keys(firstRow).forEach(col => {
                html += `<th>${col}</th>`;
            });
        }
        
        html += '</tr></thead><tbody>';
        
        sheet.data_sample.forEach(rowData => {
            html += '<tr>';
            if (sheet.headers && sheet.headers.length > 0) {
                sheet.headers.forEach(h => {
                    const cell = rowData[h.column] || {};
                    html += `<td>${cell.value !== undefined ? cell.value : ''}</td>`;
                });
            } else {
                Object.values(rowData).forEach(cell => {
                    html += `<td>${cell.value !== undefined ? cell.value : ''}</td>`;
                });
            }
            html += '</tr>';
        });
        
        html += '</tbody></table>';
        
        if (sheet.max_row > sheet.data_sample.length + 1) {
            html += `<div style="padding: 10px; text-align: center; color: #6c757d; font-size: 0.85rem;">
                ... 还有 ${sheet.max_row - sheet.data_sample.length - 1} 行
            </div>`;
        }
    } else {
        html += '<div class="empty-preview">该工作表暂无数据预览</div>';
    }
    
    previewContent.innerHTML = html;
}

async function previewFile(type) {
    if (type === 'template') {
        showPreview('template');
    }
}

async function previewDailyFile(index) {
    if (appState.dailyFiles[index]) {
        showPreview('daily');
    }
}

async function analyzeAndSuggest() {
    if (!appState.template.path || appState.dailyFiles.length === 0) {
        showNotification('请先选择模板和清单文件', 'error');
        return;
    }
    
    showNotification('正在智能分析并建议映射...', 'info');
    
    try {
        const firstDailyPath = appState.dailyFiles[0].path;
        
        const response = await fetch(`${API_BASE}/api/excel/suggest-mappings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                template_path: appState.template.path,
                daily_list_path: firstDailyPath
            })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            const suggestions = data.suggestions;
            
            if (suggestions.sheet_mappings && suggestions.sheet_mappings.length > 0) {
                const sheetMapping = suggestions.sheet_mappings[0];
                
                const sourceSelect = document.getElementById('source-sheet-select');
                const targetSelect = document.getElementById('target-sheet-select');
                
                if (sourceSelect && sheetMapping.daily_sheet) {
                    sourceSelect.value = sheetMapping.daily_sheet;
                    appState.currentSourceSheet = sheetMapping.daily_sheet;
                }
                
                if (targetSelect && sheetMapping.template_sheet) {
                    targetSelect.value = sheetMapping.template_sheet;
                    appState.currentTargetSheet = sheetMapping.template_sheet;
                }
                
                if (sheetMapping.column_matches) {
                    appState.mappingRules = [];
                    
                    sheetMapping.column_matches.forEach((match, index) => {
                        if (match.confidence > 0.5) {
                            appState.mappingRules.push({
                                index: index,
                                sourceColumns: [match.daily_header],
                                targetColumn: match.template_header,
                                operation: 'direct',
                                confidence: match.confidence
                            });
                        }
                    });
                    
                    renderMappingRules();
                    updateColumnSelects();
                    
                    showNotification(`找到 ${appState.mappingRules.length} 个推荐映射`, 'success');
                } else {
                    showNotification('未找到明显的映射关系，请手动配置', 'info');
                }
            } else {
                showNotification('未找到明显的映射关系，请手动配置', 'info');
            }
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('分析失败: ' + error.message, 'error');
    }
}

function renderMappingRules() {
    const rulesList = document.getElementById('mapping-rules-list');
    if (!rulesList) return;
    
    if (appState.mappingRules.length === 0) {
        rulesList.innerHTML = `
            <div class="empty-rules-hint">
                <p>尚未配置映射规则</p>
                <p>点击"智能分析并建议映射"或手动添加规则</p>
            </div>
        `;
        return;
    }
    
    let html = '';
    appState.mappingRules.forEach((rule, index) => {
        const opLabel = getOperationLabel(rule.operation);
        const confidenceColor = rule.confidence >= 0.8 ? 'success' : (rule.confidence >= 0.5 ? 'info' : '');
        
        html += `
            <div class="rule-item">
                <div class="rule-index">${index + 1}</div>
                <div class="rule-content">
                    <div class="rule-summary">
                        ${rule.sourceColumns.join(' + ')} → ${rule.targetColumn}
                        ${confidenceColor ? `<span style="color: ${confidenceColor === 'success' ? '#28a745' : '#17a2b8'}; font-size: 0.75rem; margin-left: 10px;">
                            (置信度: ${Math.round(rule.confidence * 100)}%)
                        </span>` : ''}
                    </div>
                    <div class="rule-detail">操作: ${opLabel}</div>
                </div>
                <div class="rule-actions">
                    <button class="btn-secondary" onclick="editMappingRule(${index})">编辑</button>
                    <button class="btn-danger" onclick="deleteMappingRule(${index})">删除</button>
                </div>
            </div>
        `;
    });
    
    rulesList.innerHTML = html;
}

function getOperationLabel(operation) {
    const labels = {
        'direct': '直接映射',
        'concat': '字符串连接',
        'sum': '求和',
        'first_non_empty': '取第一个非空值',
        'format_date': '日期格式化',
        'condition': '条件处理'
    };
    return labels[operation] || operation;
}

function addNewMappingRule() {
    appState.editingRuleIndex = null;
    appState.ruleSelectedSources = [];
    
    const sourceColSelect = document.getElementById('source-column-select');
    const targetColSelect = document.getElementById('target-column-select');
    
    if (sourceColSelect) {
        sourceColSelect.value = '';
    }
    if (targetColSelect) {
        targetColSelect.value = '';
    }
    
    document.getElementById('rule-operation-select').value = 'direct';
    document.getElementById('editing-rule-index').value = '';
    document.getElementById('selected-sources-list').innerHTML = '';
    
    updateOperationOptions();
    
    document.getElementById('mapping-rule-modal').style.display = 'flex';
}

function editMappingRule(index) {
    const rule = appState.mappingRules[index];
    appState.editingRuleIndex = index;
    appState.ruleSelectedSources = [...rule.sourceColumns];
    
    const sourceColSelect = document.getElementById('source-column-select');
    const targetColSelect = document.getElementById('target-column-select');
    const operationSelect = document.getElementById('rule-operation-select');
    
    if (operationSelect) {
        operationSelect.value = rule.operation;
    }
    
    if (targetColSelect) {
        targetColSelect.value = rule.targetColumn;
        document.getElementById('target-column-custom').value = '';
    }
    
    document.getElementById('editing-rule-index').value = index;
    
    renderSelectedSources();
    updateOperationOptions();
    
    document.getElementById('mapping-rule-modal').style.display = 'flex';
}

function deleteMappingRule(index) {
    appState.mappingRules.splice(index, 1);
    renderMappingRules();
    showNotification('规则已删除', 'info');
}

function addSourceColumn() {
    const select = document.getElementById('source-column-select');
    const value = select.value;
    
    if (!value) return;
    
    if (!appState.ruleSelectedSources.includes(value)) {
        appState.ruleSelectedSources.push(value);
        renderSelectedSources();
    }
    
    select.value = '';
}

function renderSelectedSources() {
    const list = document.getElementById('selected-sources-list');
    if (!list) return;
    
    if (appState.ruleSelectedSources.length === 0) {
        list.innerHTML = '';
        return;
    }
    
    let html = '';
    appState.ruleSelectedSources.forEach((source, index) => {
        html += `
            <span class="selected-source-tag">
                ${source}
                <button class="remove-tag" onclick="removeSourceColumn(${index})">&times;</button>
            </span>
        `;
    });
    
    list.innerHTML = html;
}

function removeSourceColumn(index) {
    appState.ruleSelectedSources.splice(index, 1);
    renderSelectedSources();
}

function updateOperationOptions() {
    const operation = document.getElementById('rule-operation-select').value;
    
    document.getElementById('concat-options').style.display = 'none';
    document.getElementById('date-options').style.display = 'none';
    document.getElementById('condition-options').style.display = 'none';
    
    if (operation === 'concat') {
        document.getElementById('concat-options').style.display = 'block';
    } else if (operation === 'format_date') {
        document.getElementById('date-options').style.display = 'block';
    } else if (operation === 'condition') {
        document.getElementById('condition-options').style.display = 'block';
    }
}

function saveMappingRule() {
    if (appState.ruleSelectedSources.length === 0) {
        showNotification('请选择至少一个源列', 'error');
        return;
    }
    
    let targetColumn = document.getElementById('target-column-select').value;
    const customTarget = document.getElementById('target-column-custom').value.trim();
    
    if (!targetColumn && !customTarget) {
        showNotification('请选择或输入目标列', 'error');
        return;
    }
    
    if (customTarget) {
        targetColumn = customTarget;
    }
    
    const operation = document.getElementById('rule-operation-select').value;
    
    const rule = {
        sourceColumns: [...appState.ruleSelectedSources],
        targetColumn: targetColumn,
        operation: operation,
        options: {}
    };
    
    if (operation === 'concat') {
        rule.options.separator = document.getElementById('concat-separator').value;
        rule.options.format = document.getElementById('concat-format').value;
    } else if (operation === 'format_date') {
        rule.options.format = document.getElementById('date-format-select').value;
    } else if (operation === 'condition') {
        rule.options.conditionType = document.getElementById('condition-type-select').value;
        rule.options.defaultValue = document.getElementById('condition-default').value;
    }
    
    if (appState.editingRuleIndex !== null) {
        appState.mappingRules[appState.editingRuleIndex] = rule;
        showNotification('规则已更新', 'success');
    } else {
        appState.mappingRules.push(rule);
        showNotification('规则已添加', 'success');
    }
    
    closeMappingRuleModal();
    renderMappingRules();
}

function closeMappingRuleModal() {
    document.getElementById('mapping-rule-modal').style.display = 'none';
    appState.editingRuleIndex = null;
    appState.ruleSelectedSources = [];
}

async function saveCurrentMapping() {
    if (appState.mappingRules.length === 0) {
        showNotification('没有可保存的映射规则', 'error');
        return;
    }
    
    document.getElementById('save-mapping-name').value = '';
    document.getElementById('save-mapping-modal').style.display = 'flex';
}

async function confirmSaveMapping() {
    const name = document.getElementById('save-mapping-name').value.trim();
    
    if (!name) {
        showNotification('请输入映射名称', 'error');
        return;
    }
    
    const mappingData = {
        name: name,
        sourceSheet: appState.currentSourceSheet,
        targetSheet: appState.currentTargetSheet,
        rules: appState.mappingRules,
        templatePath: appState.template.path
    };
    
    try {
        const response = await fetch(`${API_BASE}/api/mappings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name,
                config: mappingData
            })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification('映射已保存', 'success');
            closeSaveMappingModal();
            loadSavedMappings();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('保存失败: ' + error.message, 'error');
    }
}

function closeSaveMappingModal() {
    document.getElementById('save-mapping-modal').style.display = 'none';
}

async function loadSavedMappings() {
    try {
        const response = await fetch(`${API_BASE}/api/mappings`);
        const data = await response.json();
        
        if (data.status === 'success') {
            const select = document.getElementById('saved-mappings-select');
            if (select) {
                select.innerHTML = '<option value="">-- 选择已保存的映射 --</option>';
                data.mappings.forEach(mapping => {
                    select.innerHTML += `<option value="${mapping.id}">${mapping.name}</option>`;
                });
            }
        }
    } catch (error) {
        console.error('加载映射失败:', error);
    }
}

async function loadSavedMapping(mappingId) {
    if (!mappingId) return;
    
    try {
        const response = await fetch(`${API_BASE}/api/mappings`);
        const data = await response.json();
        
        if (data.status === 'success') {
            const mapping = data.mappings.find(m => m.id === mappingId);
            if (mapping && mapping.config) {
                appState.currentSourceSheet = mapping.config.sourceSheet;
                appState.currentTargetSheet = mapping.config.targetSheet;
                appState.mappingRules = mapping.config.rules || [];
                
                const sourceSelect = document.getElementById('source-sheet-select');
                const targetSelect = document.getElementById('target-sheet-select');
                
                if (sourceSelect && appState.currentSourceSheet) {
                    sourceSelect.value = appState.currentSourceSheet;
                }
                if (targetSelect && appState.currentTargetSheet) {
                    targetSelect.value = appState.currentTargetSheet;
                }
                
                renderMappingRules();
                showNotification('映射已加载', 'success');
            }
        }
    } catch (error) {
        showNotification('加载失败: ' + error.message, 'error');
    }
}

function initStep3() {
    updateConfigSummary();
}

function updateConfigSummary() {
    const summaryContent = document.getElementById('config-summary');
    if (!summaryContent) return;
    
    let html = '';
    
    html += `
        <div class="summary-item">
            <div class="label">模板文件</div>
            <div class="value">${appState.template.name || '未选择'}</div>
        </div>
        <div class="summary-item">
            <div class="label">清单文件数量</div>
            <div class="value">${appState.dailyFiles.length} 个</div>
        </div>
        <div class="summary-item">
            <div class="label">映射规则数量</div>
            <div class="value">${appState.mappingRules.length} 条</div>
        </div>
        <div class="summary-item">
            <div class="label">目标工作表</div>
            <div class="value">${appState.currentTargetSheet || '未选择'}</div>
        </div>
    `;
    
    if (appState.dailyFiles.length > 0) {
        html += `
            <div class="summary-item">
                <div class="label">清单文件</div>
                <div class="value">${appState.dailyFiles.map(f => f.name).join(', ')}</div>
            </div>
        `;
    }
    
    summaryContent.innerHTML = html;
}

async function executeProcessing() {
    if (!appState.template.path || appState.dailyFiles.length === 0) {
        showErrorDialog('请先选择模板和清单文件');
        return;
    }
    
    const executeBtn = document.getElementById('execute-btn');
    executeBtn.disabled = true;
    executeBtn.textContent = '处理中...';
    
    showNotification('正在处理数据...', 'info');
    
    try {
        const outputFilename = document.getElementById('output-filename').value.trim();
        const outputDir = document.getElementById('output-dir').value.trim();
        
        const mappings = appState.mappingRules.map(rule => ({
            name: `Mapping_${appState.currentTargetSheet}`,
            source_sheet: appState.currentSourceSheet,
            target_sheet: appState.currentTargetSheet,
            rules: [{
                source_columns: rule.sourceColumns,
                target_column: rule.targetColumn,
                operation: rule.operation,
                condition: rule.options,
                format: rule.options && rule.options.format
            }]
        }));
        
        const requestBody = {
            template_path: appState.template.path,
            daily_list_paths: appState.dailyFiles.map(f => f.path),
            mappings: mappings.length > 0 ? mappings : null,
            clear_existing_data: document.getElementById('clear-existing-data').checked,
            preserve_formulas: document.getElementById('preserve-formulas').checked
        };
        
        if (outputFilename) {
            requestBody.output_filename = outputFilename;
        }
        
        const response = await fetch(`${API_BASE}/api/excel/process`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody)
        });
        
        const data = await response.json();
        
        const resultDiv = document.getElementById('processing-result');
        const resultContent = document.getElementById('result-content');
        
        resultDiv.style.display = 'block';
        
        if (data.status === 'success') {
            resultContent.innerHTML = `
                <div class="result-success">
                    <h4>✅ 处理成功!</h4>
                    <p>${data.message}</p>
                    <p><strong>输出文件:</strong> ${data.output_file}</p>
                    <p><strong>处理记录数:</strong> ${data.records_processed}</p>
                    <p><strong>合并文件数:</strong> ${data.files_merged}</p>
                </div>
                <div style="margin-top: 15px;">
                    <a href="${API_BASE}/api/download/report/${encodeURIComponent(data.output_file)}" 
                       class="btn-primary" 
                       style="text-decoration: none; display: inline-block;">
                        📥 下载报表
                    </a>
                </div>
            `;
            showNotification('处理成功!', 'success');
        } else {
            resultContent.innerHTML = `
                <div class="result-error">
                    <h4>❌ 处理失败</h4>
                    <p>${data.message}</p>
                    ${data.traceback ? `<details style="margin-top: 10px;"><summary>详细错误</summary><pre>${data.traceback}</pre></details>` : ''}
                </div>
            `;
            
            const errorDetails = data.traceback ? data.message + '\n\n' + data.traceback : data.message;
            showErrorDialog(errorDetails);
        }
        
    } catch (error) {
        showErrorDialog(error.message);
    } finally {
        executeBtn.disabled = false;
        executeBtn.textContent = '▶️ 开始处理';
    }
}

function initStep4() {
    if (appState.template.path) {
        document.getElementById('quick-task-name').value = `自动报表_${new Date().toISOString().slice(0, 10)}`;
    }
    refreshTasks();
}

function updateQuickScheduleOptions() {
    const type = document.getElementById('quick-schedule-type').value;
    
    document.getElementById('weekly-options').style.display = 'none';
    document.getElementById('monthly-options').style.display = 'none';
    document.getElementById('interval-options').style.display = 'none';
    document.getElementById('schedule-time-options').style.display = 'block';
    
    if (type === 'weekly') {
        document.getElementById('weekly-options').style.display = 'block';
    } else if (type === 'monthly') {
        document.getElementById('monthly-options').style.display = 'block';
    } else if (type === 'interval') {
        document.getElementById('interval-options').style.display = 'block';
        document.getElementById('schedule-time-options').style.display = 'none';
    }
}

async function createQuickTask() {
    const taskName = document.getElementById('quick-task-name').value.trim();
    
    if (!taskName) {
        showNotification('请输入任务名称', 'error');
        return;
    }
    
    if (!appState.template.path || appState.dailyFiles.length === 0) {
        showNotification('请先选择模板和清单文件', 'error');
        return;
    }
    
    const scheduleType = document.getElementById('quick-schedule-type').value;
    const scheduleConfig = {};
    
    if (scheduleType !== 'interval') {
        const timeInput = document.getElementById('quick-execution-time').value;
        const [hour, minute] = timeInput.split(':').map(Number);
        const second = parseInt(document.getElementById('quick-execution-second').value) || 0;
        
        scheduleConfig.hour = hour;
        scheduleConfig.minute = minute;
        scheduleConfig.second = second;
    }
    
    if (scheduleType === 'weekly') {
        const weekdays = Array.from(document.querySelectorAll('.weekday-check:checked')).map(cb => cb.value);
        if (weekdays.length === 0) {
            showNotification('请至少选择一个星期', 'error');
            return;
        }
        scheduleConfig.day_of_week = weekdays.join(',');
    } else if (scheduleType === 'monthly') {
        scheduleConfig.day = parseInt(document.getElementById('quick-monthly-day').value) || 1;
    } else if (scheduleType === 'interval') {
        scheduleConfig.interval_minutes = parseInt(document.getElementById('quick-interval-minutes').value) || 60;
    }
    
    const dailyDirs = [];
    appState.dailyFiles.forEach(file => {
        const dir = file.path.substring(0, file.path.lastIndexOf(/[\\\/]/));
        if (!dailyDirs.includes(dir) && dir) {
            dailyDirs.push(dir);
        }
    });
    
    const dailyDir = dailyDirs.length > 0 ? dailyDirs[0] : 
        (appState.dailyFiles[0] ? appState.dailyFiles[0].path : '');
    
    const mappings = appState.mappingRules.map(rule => ({
        name: `Mapping_${appState.currentTargetSheet}`,
        source_sheet: appState.currentSourceSheet,
        target_sheet: appState.currentTargetSheet,
        rules: [{
            source_columns: rule.sourceColumns,
            target_column: rule.targetColumn,
            operation: rule.operation,
            condition: rule.options
        }]
    }));
    
    try {
        const response = await fetch(`${API_BASE}/api/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                task_name: taskName,
                template_path: appState.template.path,
                daily_list_dir: dailyDir,
                schedule_config: {
                    type: scheduleType,
                    ...scheduleConfig
                },
                mappings: mappings
            })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification('任务创建成功', 'success');
            refreshTasks();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('创建失败: ' + error.message, 'error');
    }
}

async function refreshTasks() {
    try {
        const response = await fetch(`${API_BASE}/api/tasks`);
        const data = await response.json();
        
        renderTasks(data.tasks);
    } catch (error) {
        console.error('刷新任务列表失败:', error);
    }
}

function renderTasks(tasks) {
    const container = document.getElementById('tasks-container');
    if (!container) return;
    
    if (!tasks || tasks.length === 0) {
        container.innerHTML = `
            <div class="empty-tasks-hint">
                <p>暂无定时任务</p>
                <p>点击"新建定时任务"创建自动执行的任务</p>
            </div>
        `;
        return;
    }
    
    let html = '';
    tasks.forEach(task => {
        const statusClass = task.status === 'running' ? 'running' : 'paused';
        const statusText = task.status === 'running' ? '运行中' : '已暂停';
        
        let scheduleText = '';
        const scheduleConfig = task.schedule_config || {};
        const scheduleType = task.schedule_type || scheduleConfig.type || 'daily';
        
        if (scheduleType === 'daily') {
            scheduleText = `每天 ${scheduleConfig.hour || 9}:${String(scheduleConfig.minute || 0).padStart(2, '0')}`;
        } else if (scheduleType === 'weekly') {
            scheduleText = `每周 ${scheduleConfig.day_of_week || '工作日'} ${scheduleConfig.hour || 9}:${String(scheduleConfig.minute || 0).padStart(2, '0')}`;
        } else if (scheduleType === 'monthly') {
            scheduleText = `每月${scheduleConfig.day || 1}日 ${scheduleConfig.hour || 9}:${String(scheduleConfig.minute || 0).padStart(2, '0')}`;
        } else if (scheduleType === 'interval') {
            scheduleText = `每${scheduleConfig.interval_minutes || 60}分钟`;
        } else {
            scheduleText = scheduleType;
        }
        
        html += `
            <div class="task-card">
                <div class="task-header">
                    <span class="task-name">${task.name}</span>
                    <span class="task-status ${statusClass}">${statusText}</span>
                </div>
                <div class="task-details">
                    <p><strong>调度:</strong> ${scheduleText}</p>
                    <p><strong>模板:</strong> ${task.template_path || '-'}</p>
                    <p><strong>清单目录:</strong> ${task.daily_list_dir || '-'}</p>
                    <p><strong>上次运行:</strong> ${task.last_run ? formatISODate(task.last_run) : '从未运行'}</p>
                    <p><strong>下次运行:</strong> ${task.next_run ? formatISODate(task.next_run) : '待定'}</p>
                    ${task.last_error ? `<p style="color: #dc3545;"><strong>上次错误:</strong> ${task.last_error}</p>` : ''}
                    ${task.last_success ? `<p style="color: #28a745;"><strong>上次成功:</strong> ${formatISODate(task.last_success)}</p>` : ''}
                </div>
                <div class="task-actions">
                    <button class="btn-secondary" onclick="editTask('${task.id}')">✏️ 编辑</button>
                    <button class="btn-secondary" onclick="runTaskNow('${task.id}')">▶️ 立即执行</button>
                    ${task.status === 'paused' ? 
                        `<button class="btn-success" onclick="resumeTask('${task.id}')">▶️ 恢复</button>` :
                        `<button class="btn-warning" onclick="pauseTask('${task.id}')">⏸️ 暂停</button>`
                    }
                    <button class="btn-danger" onclick="deleteTask('${task.id}')">🗑️ 删除</button>
                </div>
            </div>
        `;
    });
    
    container.innerHTML = html;
}

function showNewTaskModal() {
    document.getElementById('task-modal-title').textContent = '新建定时任务';
    document.getElementById('edit-task-id').value = '';
    document.getElementById('task-name').value = '';
    document.getElementById('task-template-path').value = '';
    document.getElementById('task-daily-dir').value = '';
    document.getElementById('task-schedule-type').value = 'daily';
    document.getElementById('task-execution-time').value = '09:00';
    document.getElementById('task-execution-second').value = '0';
    document.getElementById('task-output-dir').value = '';
    document.getElementById('task-cron-expr').value = '';
    
    updateTaskScheduleOptions();
    
    document.getElementById('task-modal').style.display = 'flex';
}

function closeTaskModal() {
    document.getElementById('task-modal').style.display = 'none';
}

function updateTaskScheduleOptions() {
    const type = document.getElementById('task-schedule-type').value;
    
    document.getElementById('task-time-options').style.display = 'block';
    document.getElementById('task-weekly-options').style.display = 'none';
    document.getElementById('task-monthly-options').style.display = 'none';
    document.getElementById('task-interval-options').style.display = 'none';
    document.getElementById('task-cron-options').style.display = 'none';
    
    if (type === 'weekly') {
        document.getElementById('task-weekly-options').style.display = 'block';
    } else if (type === 'monthly') {
        document.getElementById('task-monthly-options').style.display = 'block';
    } else if (type === 'interval') {
        document.getElementById('task-interval-options').style.display = 'block';
        document.getElementById('task-time-options').style.display = 'none';
    } else if (type === 'cron') {
        document.getElementById('task-cron-options').style.display = 'block';
        document.getElementById('task-time-options').style.display = 'none';
    }
}

async function editTask(taskId) {
    try {
        const response = await fetch(`${API_BASE}/api/tasks`);
        const data = await response.json();
        const task = data.tasks.find(t => t.id === taskId);
        
        if (!task) {
            showNotification('任务不存在', 'error');
            return;
        }
        
        document.getElementById('task-modal-title').textContent = '编辑定时任务';
        document.getElementById('edit-task-id').value = taskId;
        document.getElementById('task-name').value = task.name || '';
        document.getElementById('task-template-path').value = task.template_path || '';
        document.getElementById('task-daily-dir').value = task.daily_list_dir || '';
        document.getElementById('task-output-dir').value = task.output_dir || '';
        
        const scheduleConfig = task.schedule_config || {};
        const scheduleType = task.schedule_type || scheduleConfig.type || 'daily';
        
        document.getElementById('task-schedule-type').value = scheduleType;
        
        if (scheduleConfig.hour !== undefined && scheduleConfig.minute !== undefined) {
            document.getElementById('task-execution-time').value = 
                `${String(scheduleConfig.hour).padStart(2, '0')}:${String(scheduleConfig.minute).padStart(2, '0')}`;
        } else {
            document.getElementById('task-execution-time').value = '09:00';
        }
        document.getElementById('task-execution-second').value = scheduleConfig.second || 0;
        
        if (scheduleConfig.interval_minutes) {
            document.getElementById('task-interval-minutes').value = scheduleConfig.interval_minutes;
        }
        
        if (scheduleConfig.day) {
            document.getElementById('task-monthly-day').value = scheduleConfig.day;
        }
        
        if (task.cron_expression) {
            document.getElementById('task-cron-expr').value = task.cron_expression;
        }
        
        updateTaskScheduleOptions();
        
        document.getElementById('task-modal').style.display = 'flex';
        
    } catch (error) {
        showNotification('获取任务详情失败', 'error');
    }
}

async function saveTask() {
    const taskId = document.getElementById('edit-task-id').value;
    const taskName = document.getElementById('task-name').value.trim();
    const templatePath = document.getElementById('task-template-path').value.trim();
    const dailyDir = document.getElementById('task-daily-dir').value.trim();
    
    if (!taskName || !templatePath || !dailyDir) {
        showNotification('请填写必填字段', 'error');
        return;
    }
    
    const scheduleType = document.getElementById('task-schedule-type').value;
    const scheduleConfig = {};
    
    if (scheduleType !== 'interval' && scheduleType !== 'cron') {
        const timeInput = document.getElementById('task-execution-time').value;
        const [hour, minute] = timeInput.split(':').map(Number);
        const second = parseInt(document.getElementById('task-execution-second').value) || 0;
        
        scheduleConfig.hour = hour;
        scheduleConfig.minute = minute;
        scheduleConfig.second = second;
    }
    
    if (scheduleType === 'weekly') {
        const weekdays = Array.from(document.querySelectorAll('.task-weekday-check:checked')).map(cb => cb.value);
        if (weekdays.length === 0) {
            showNotification('请至少选择一个星期', 'error');
            return;
        }
        scheduleConfig.day_of_week = weekdays.join(',');
    } else if (scheduleType === 'monthly') {
        scheduleConfig.day = parseInt(document.getElementById('task-monthly-day').value) || 1;
    } else if (scheduleType === 'interval') {
        scheduleConfig.interval_minutes = parseInt(document.getElementById('task-interval-minutes').value) || 60;
    }
    
    const outputDir = document.getElementById('task-output-dir').value.trim();
    const cronExpr = document.getElementById('task-cron-expr').value.trim();
    
    const requestBody = {
        task_name: taskName,
        template_path: templatePath,
        daily_list_dir: dailyDir,
        schedule_config: {
            type: scheduleType,
            ...scheduleConfig
        }
    };
    
    if (outputDir) {
        requestBody.output_dir = outputDir;
    }
    
    if (scheduleType === 'cron' && cronExpr) {
        requestBody.schedule_config.cron_expression = cronExpr;
    }
    
    try {
        let response;
        if (taskId) {
            response = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });
        } else {
            response = await fetch(`${API_BASE}/api/tasks`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });
        }
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification(taskId ? '任务更新成功' : '任务创建成功', 'success');
            closeTaskModal();
            refreshTasks();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('保存任务失败: ' + error.message, 'error');
    }
}

async function pauseTask(taskId) {
    try {
        const response = await fetch(`${API_BASE}/api/tasks/${taskId}/pause`, {
            method: 'POST'
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification(data.message, 'success');
            refreshTasks();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('操作失败: ' + error.message, 'error');
    }
}

async function resumeTask(taskId) {
    try {
        const response = await fetch(`${API_BASE}/api/tasks/${taskId}/resume`, {
            method: 'POST'
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification(data.message, 'success');
            refreshTasks();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('操作失败: ' + error.message, 'error');
    }
}

async function deleteTask(taskId) {
    if (!confirm('确定要删除这个任务吗？此操作不可撤销。')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification(data.message, 'success');
            refreshTasks();
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('删除失败: ' + error.message, 'error');
    }
}

async function runTaskNow(taskId) {
    try {
        const response = await fetch(`${API_BASE}/api/tasks/${taskId}/run`, {
            method: 'POST'
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            showNotification('任务已开始执行，请稍后查看结果', 'success');
            setTimeout(() => refreshTasks(), 2000);
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('执行失败: ' + error.message, 'error');
    }
}

let browserMode = null;
let browserCurrentPath = '';
let selectedBrowserFiles = [];

function openFileBrowser(mode, initialPath = '') {
    browserMode = mode;
    browserCurrentPath = initialPath;
    selectedBrowserFiles = [];
    
    const title = document.getElementById('browser-title');
    const confirmBtn = document.getElementById('browser-confirm-btn');
    
    if (mode === 'template') {
        title.textContent = '选择模板文件';
        confirmBtn.style.display = 'block';
    } else if (mode === 'daily') {
        title.textContent = '选择清单文件 (支持多选)';
        confirmBtn.style.display = 'block';
    } else if (mode === 'output') {
        title.textContent = '选择输出目录';
        confirmBtn.style.display = 'block';
    }
    
    loadBrowserDirectory(initialPath);
    
    document.getElementById('file-browser-modal').style.display = 'flex';
}

function closeFileBrowser() {
    document.getElementById('file-browser-modal').style.display = 'none';
}

async function loadBrowserDirectory(path) {
    browserCurrentPath = path;
    document.getElementById('browser-current-path').textContent = path || '此电脑';
    selectedBrowserFiles = [];
    
    try {
        const response = await fetch(`${API_BASE}/api/filesystem/list`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: path })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            renderBrowserItems(data.items);
        } else {
            showNotification(data.message, 'error');
        }
    } catch (error) {
        showNotification('加载目录失败: ' + error.message, 'error');
    }
}

function renderBrowserItems(items) {
    const list = document.getElementById('file-browser-list');
    if (!list) return;
    
    if (!items || items.length === 0) {
        list.innerHTML = '<div class="empty-hint">目录为空</div>';
        return;
    }
    
    let html = '';
    items.forEach(item => {
        let icon = '📄';
        if (item.type === 'drive') icon = '💾';
        else if (item.type === 'directory') icon = '📁';
        else if (item.type === 'excel') icon = '📊';
        
        const isSelected = selectedBrowserFiles.includes(item.path);
        const selectedClass = isSelected ? 'selected' : '';
        
        const itemMeta = item.size ? formatFileSize(item.size) : '';
        
        html += `
            <div class="browser-item ${selectedClass}" 
                 onclick="handleBrowserItemClick(event, '${item.type}', '${item.path.replace(/'/g, "\\'")}')"
                 data-path="${item.path}">
                <span class="item-icon">${icon}</span>
                <span class="item-name">${item.name}</span>
                <span class="item-meta">${itemMeta}</span>
            </div>
        `;
    });
    
    list.innerHTML = html;
}

function handleBrowserItemClick(event, type, path) {
    if (type === 'drive' || type === 'directory') {
        loadBrowserDirectory(path);
    } else if (type === 'excel') {
        if (browserMode === 'template') {
            selectedBrowserFiles = [path];
            document.querySelectorAll('.browser-item').forEach(item => {
                item.classList.remove('selected');
            });
            event.currentTarget.classList.add('selected');
        } else if (browserMode === 'daily') {
            const index = selectedBrowserFiles.indexOf(path);
            if (index === -1) {
                selectedBrowserFiles.push(path);
                event.currentTarget.classList.add('selected');
            } else {
                selectedBrowserFiles.splice(index, 1);
                event.currentTarget.classList.remove('selected');
            }
        }
    }
}

function goToParentDir() {
    if (!browserCurrentPath) return;
    
    const parentPath = browserCurrentPath.substring(0, browserCurrentPath.lastIndexOf(/[\\\/]/));
    loadBrowserDirectory(parentPath);
}

async function confirmFileSelection() {
    if (browserMode === 'output') {
        document.getElementById('output-dir').value = browserCurrentPath;
    } else if (browserMode === 'template') {
        if (selectedBrowserFiles.length > 0) {
            const path = selectedBrowserFiles[0];
            document.getElementById('template-path-input').value = path;
            await validateTemplatePathWithPath(path);
        }
    } else if (browserMode === 'daily') {
        if (selectedBrowserFiles.length > 0) {
            for (const path of selectedBrowserFiles) {
                if (!appState.dailyFiles.some(f => f.path === path)) {
                    const fileInfo = await analyzeExcelFile(path);
                    appState.dailyFiles.push({
                        type: 'path',
                        path: path,
                        name: path.split(/[\\\/]/).pop(),
                        info: fileInfo
                    });
                }
            }
            renderSelectedFiles();
            updateStepNextButton();
        }
    }
    
    closeFileBrowser();
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatISODate(isoString) {
    if (!isoString) return '-';
    try {
        const date = new Date(isoString);
        return date.toLocaleString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    } catch {
        return isoString;
    }
}

function showNotification(message, type) {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notification-message');
    
    messageEl.textContent = message;
    notification.className = `notification ${type}`;
    notification.style.display = 'block';
    
    setTimeout(() => {
        notification.style.display = 'none';
    }, 4000);
}

const errorMessages = {
    'ENOENT': {
        message: '文件或目录不存在',
        suggestion: '请检查文件路径是否正确，确保文件未被删除或移动。'
    },
    'EACCES': {
        message: '权限不足，无法访问文件',
        suggestion: '请检查文件权限，确保当前用户有读取权限。'
    },
    'EPERM': {
        message: '操作被拒绝',
        suggestion: '请检查文件是否被其他程序占用，或尝试以管理员身份运行。'
    },
    'EISDIR': {
        message: '期望的是文件，但路径指向目录',
        suggestion: '请选择具体的Excel文件（.xlsx或.xls），而不是文件夹。'
    },
    'ENOTDIR': {
        message: '路径中的某个部分不是目录',
        suggestion: '请检查文件路径格式是否正确。'
    },
    'ETIMEDOUT': {
        message: '操作超时',
        suggestion: '文件可能过大或网络延迟，请稍后重试。'
    },
    'file_not_found': {
        message: '文件不存在',
        suggestion: '请确保文件路径正确，文件未被删除或移动。'
    },
    'invalid_file': {
        message: '无效的Excel文件',
        suggestion: '请确保文件是有效的.xlsx或.xls格式，且文件未损坏。'
    },
    'sheet_not_found': {
        message: '工作表不存在',
        suggestion: '请检查工作表名称是否正确，确保工作表未被删除。'
    },
    'no_data': {
        message: '文件中没有有效数据',
        suggestion: '请检查Excel文件是否包含数据，且表头行格式正确。'
    },
    'column_not_found': {
        message: '找不到指定的列',
        suggestion: '请检查列名是否正确，确保列名未被修改。'
    },
    'permission_denied': {
        message: '权限被拒绝',
        suggestion: '请确保文件未被其他程序打开（如Excel），关闭后重试。'
    },
    'template_error': {
        message: '模板文件处理失败',
        suggestion: '请检查模板文件是否为有效的Excel格式，且未被损坏。'
    },
    'daily_list_error': {
        message: '清单文件处理失败',
        suggestion: '请检查清单文件是否为有效的Excel格式，且数据格式正确。'
    },
    'mapping_error': {
        message: '数据映射配置错误',
        suggestion: '请检查映射规则配置，确保源列和目标列正确对应。'
    },
    'output_error': {
        message: '输出文件创建失败',
        suggestion: '请检查输出目录是否存在，且有写入权限。'
    },
    'network_error': {
        message: '网络连接失败',
        suggestion: '请检查网络连接，或稍后重试。'
    },
    'server_error': {
        message: '服务器内部错误',
        suggestion: '请检查服务器日志，或联系技术支持。'
    },
    'validation_failed': {
        message: '数据验证失败',
        suggestion: '请检查输入的数据格式是否正确。'
    }
};

function getErrorMessage(errorText) {
    if (!errorText) {
        return {
            type: '未知错误',
            message: '发生未知错误',
            suggestion: '请尝试重新操作，或检查控制台日志获取详细信息。',
            details: errorText
        };
    }
    
    const lowerError = errorText.toLowerCase();
    
    for (const [key, value] of Object.entries(errorMessages)) {
        if (lowerError.includes(key.toLowerCase())) {
            return {
                type: key === key.toUpperCase() ? '系统错误' : '操作错误',
                message: value.message,
                suggestion: value.suggestion,
                details: errorText
            };
        }
    }
    
    if (lowerError.includes('excel') || lowerError.includes('xlsx') || lowerError.includes('xls')) {
        return {
            type: '文件格式错误',
            message: 'Excel文件处理失败',
            suggestion: '请确保文件是有效的.xlsx或.xls格式，且文件未被损坏或被其他程序占用。',
            details: errorText
        };
    }
    
    if (lowerError.includes('permission') || lowerError.includes('拒绝访问') || lowerError.includes('access')) {
        return {
            type: '权限错误',
            message: '权限不足，无法访问文件',
            suggestion: '请确保文件未被Excel或其他程序打开，关闭后重试。',
            details: errorText
        };
    }
    
    if (lowerError.includes('not found') || lowerError.includes('不存在') || lowerError.includes('找不到')) {
        return {
            type: '文件不存在',
            message: '找不到指定的文件',
            suggestion: '请检查文件路径是否正确，确保文件未被删除或移动。',
            details: errorText
        };
    }
    
    if (lowerError.includes('timeout') || lowerError.includes('超时')) {
        return {
            type: '操作超时',
            message: '操作超时',
            suggestion: '文件可能过大，请尝试使用较小的文件，或增加等待时间。',
            details: errorText
        };
    }
    
    return {
        type: '操作错误',
        message: errorText.length > 200 ? errorText.substring(0, 200) + '...' : errorText,
        suggestion: '请检查输入是否正确，或尝试重新操作。',
        details: errorText
    };
}

function showErrorDialog(errorText, errorType = 'error') {
    const errorInfo = getErrorMessage(errorText);
    
    document.getElementById('error-type-badge').textContent = errorInfo.type;
    document.getElementById('error-message').textContent = errorInfo.message;
    
    const detailsEl = document.getElementById('error-details');
    const detailContent = document.getElementById('error-detail-content');
    
    if (errorInfo.details && errorInfo.details !== errorInfo.message) {
        detailContent.textContent = errorInfo.details;
        detailsEl.style.display = 'block';
    } else {
        detailsEl.style.display = 'none';
    }
    
    const suggestionEl = document.getElementById('error-suggestion');
    if (errorInfo.suggestion) {
        suggestionEl.textContent = '💡 建议：' + errorInfo.suggestion;
        suggestionEl.style.display = 'block';
    } else {
        suggestionEl.style.display = 'none';
    }
    
    document.getElementById('error-dialog-overlay').style.display = 'flex';
}

function closeErrorDialog() {
    document.getElementById('error-dialog-overlay').style.display = 'none';
}

function updateTargetOptions() {
    const operation = document.getElementById('target-operation-select').value;
    
    const allOptions = [
        'target-select-option', 'target-create-option', 'target-copy-option', 
        'target-merge-option', 'target-copy-special-option', 'target-copy-range-option',
        'target-rename-option', 'target-delete-option', 'target-move-option',
        'target-hide-option', 'target-insert-rows-option', 'target-insert-columns-option',
        'target-delete-rows-option', 'target-delete-columns-option', 'target-clear-data-option',
        'target-copy-to-template-option', 'target-copy-from-template-option'
    ];
    
    allOptions.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    
    switch (operation) {
        case 'select':
            document.getElementById('target-select-option').style.display = 'block';
            break;
        case 'create':
            document.getElementById('target-create-option').style.display = 'block';
            break;
        case 'copy':
            document.getElementById('target-copy-option').style.display = 'block';
            populateCopySourceSheets();
            break;
        case 'copy-special':
            document.getElementById('target-copy-special-option').style.display = 'block';
            populateCopySpecialSourceSheets();
            break;
        case 'copy-range':
            document.getElementById('target-copy-range-option').style.display = 'block';
            populateCopyRangeSheets();
            break;
        case 'merge':
            document.getElementById('target-merge-option').style.display = 'block';
            populateMergeTargetSheets();
            break;
        case 'rename':
            document.getElementById('target-rename-option').style.display = 'block';
            populateRenameSourceSheets();
            break;
        case 'delete':
            document.getElementById('target-delete-option').style.display = 'block';
            populateDeleteSheets();
            break;
        case 'move':
            document.getElementById('target-move-option').style.display = 'block';
            populateMoveSheets();
            break;
        case 'hide':
            document.getElementById('target-hide-option').style.display = 'block';
            populateHideSheets();
            break;
        case 'insert-rows':
            document.getElementById('target-insert-rows-option').style.display = 'block';
            populateInsertRowsSheets();
            break;
        case 'insert-columns':
            document.getElementById('target-insert-columns-option').style.display = 'block';
            populateInsertColumnsSheets();
            break;
        case 'delete-rows':
            document.getElementById('target-delete-rows-option').style.display = 'block';
            populateDeleteRowsSheets();
            setupDeleteRowsEvents();
            break;
        case 'delete-columns':
            document.getElementById('target-delete-columns-option').style.display = 'block';
            populateDeleteColumnsSheets();
            break;
        case 'clear-data':
            document.getElementById('target-clear-data-option').style.display = 'block';
            populateClearDataSheets();
            setupClearDataEvents();
            break;
        case 'copy-to-template':
            document.getElementById('target-copy-to-template-option').style.display = 'block';
            populateCopyToTemplateFiles();
            setupCopyToTemplateEvents();
            break;
        case 'copy-from-template':
            document.getElementById('target-copy-from-template-option').style.display = 'block';
            populateCopyFromTemplateSheets();
            setupCopyFromTemplateEvents();
            break;
    }
}

function populateCopySpecialSourceSheets() {
    const select = document.getElementById('copy-special-source-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择要复制的工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateCopyRangeSheets() {
    const sourceSelect = document.getElementById('copy-range-source-sheet-select');
    const targetSelect = document.getElementById('copy-range-target-sheet-select');
    
    if (sourceSelect && appState.template.info) {
        sourceSelect.innerHTML = '<option value="">-- 选择源工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            sourceSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
    
    if (targetSelect && appState.template.info) {
        targetSelect.innerHTML = '<option value="">-- 选择目标工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            targetSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
}

function populateRenameSourceSheets() {
    const select = document.getElementById('rename-source-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateDeleteSheets() {
    const select = document.getElementById('delete-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateMoveSheets() {
    const sourceSelect = document.getElementById('move-source-sheet-select');
    const targetSelect = document.getElementById('move-target-sheet-select');
    
    if (sourceSelect && appState.template.info) {
        sourceSelect.innerHTML = '<option value="">-- 选择要移动的工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            sourceSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
    
    if (targetSelect && appState.template.info) {
        targetSelect.innerHTML = '<option value="">-- 选择目标工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            targetSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
}

function populateHideSheets() {
    const select = document.getElementById('hide-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateInsertRowsSheets() {
    const select = document.getElementById('insert-rows-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateInsertColumnsSheets() {
    const select = document.getElementById('insert-columns-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateDeleteRowsSheets() {
    const select = document.getElementById('delete-rows-sheet-select');
    const columnSelect = document.getElementById('delete-rows-condition-column');
    
    if (select && appState.template.info) {
        select.innerHTML = '<option value="">-- 选择工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
    
    if (columnSelect && appState.template.info) {
        columnSelect.innerHTML = '<option value="">-- 选择列 --</option>';
        const firstSheet = appState.template.info.sheets[0];
        if (firstSheet && firstSheet.headers) {
            firstSheet.headers.forEach(header => {
                columnSelect.innerHTML += `<option value="${header.value}">${header.column} - ${header.value}</option>`;
            });
        }
    }
}

function populateDeleteColumnsSheets() {
    const select = document.getElementById('delete-columns-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateClearDataSheets() {
    const select = document.getElementById('clear-data-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateCopyToTemplateFiles() {
    const fileSelect = document.getElementById('copy-to-template-source-file-select');
    const sheetSelect = document.getElementById('copy-to-template-source-sheet-select');
    
    if (fileSelect && appState.dailyFiles.length > 0) {
        fileSelect.innerHTML = '<option value="">-- 选择清单文件 --</option>';
        appState.dailyFiles.forEach((file, index) => {
            fileSelect.innerHTML += `<option value="${index}">${file.name}</option>`;
        });
    }
    
    if (sheetSelect) {
        sheetSelect.innerHTML = '<option value="">-- 先选择文件 --</option>';
    }
}

function populateCopyFromTemplateSheets() {
    const sourceSelect = document.getElementById('copy-from-template-source-sheet-select');
    const targetSelect = document.getElementById('copy-from-template-target-sheet-select');
    
    if (sourceSelect && appState.template.info) {
        sourceSelect.innerHTML = '<option value="">-- 选择源工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            sourceSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
    
    if (targetSelect && appState.template.info) {
        targetSelect.innerHTML = '<option value="">-- 选择目标工作表 --</option>';
        appState.template.info.sheets.forEach(sheet => {
            targetSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
    }
}

function setupDeleteRowsEvents() {
    const typeSelect = document.getElementById('delete-rows-type');
    if (typeSelect) {
        typeSelect.addEventListener('change', function() {
            const rangeGroup = document.getElementById('delete-rows-range-group');
            const conditionGroup = document.getElementById('delete-rows-condition-group');
            
            if (this.value === 'condition') {
                rangeGroup.style.display = 'none';
                conditionGroup.style.display = 'block';
            } else {
                rangeGroup.style.display = 'block';
                conditionGroup.style.display = 'none';
            }
        });
    }
}

function setupClearDataEvents() {
    const scopeSelect = document.getElementById('clear-data-scope');
    if (scopeSelect) {
        scopeSelect.addEventListener('change', function() {
            const rangeGroup = document.getElementById('clear-data-range-group');
            rangeGroup.style.display = this.value === 'range' ? 'block' : 'none';
        });
    }
}

function setupCopyToTemplateEvents() {
    const fileSelect = document.getElementById('copy-to-template-source-file-select');
    const sheetSelect = document.getElementById('copy-to-template-source-sheet-select');
    
    if (fileSelect && sheetSelect) {
        fileSelect.addEventListener('change', function() {
            const fileIndex = parseInt(this.value);
            if (!isNaN(fileIndex) && appState.dailyFiles[fileIndex] && appState.dailyFiles[fileIndex].info) {
                sheetSelect.innerHTML = '<option value="">-- 选择源工作表 --</option>';
                appState.dailyFiles[fileIndex].info.sheets.forEach(sheet => {
                    sheetSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
                });
            } else {
                sheetSelect.innerHTML = '<option value="">-- 文件分析中... --</option>';
            }
        });
    }
}

function setupCopyFromTemplateEvents() {
    const positionSelect = document.getElementById('copy-from-template-position');
    const targetGroup = document.getElementById('copy-from-template-target-group');
    
    if (positionSelect && targetGroup) {
        positionSelect.addEventListener('change', function() {
            targetGroup.style.display = (this.value === 'before' || this.value === 'after') ? 'block' : 'none';
        });
    }
}

async function openFileBrowserFromPath(mode) {
    const inputId = mode === 'template' ? 'template-path-input' : 'daily-path-input';
    const inputEl = document.getElementById(inputId);
    let path = inputEl ? inputEl.value.trim() : '';
    
    if (path) {
        if (path.endsWith('.xlsx') || path.endsWith('.xls')) {
            const lastSeparator = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
            if (lastSeparator > 0) {
                path = path.substring(0, lastSeparator);
            }
        }
        
        try {
            const response = await fetch(`${API_BASE}/api/filesystem/list`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: path })
            });
            
            const data = await response.json();
            
            if (data.status === 'success') {
                openFileBrowser(mode, path);
                return;
            } else {
                showNotification(`路径不存在: ${path}`, 'error');
                openFileBrowser(mode);
                return;
            }
        } catch (error) {
            showNotification(`无法访问路径: ${path}`, 'error');
            openFileBrowser(mode);
            return;
        }
    }
    
    openFileBrowser(mode);
}

function populateCopySourceSheets() {
    const select = document.getElementById('copy-source-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择要复制的工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function populateMergeTargetSheets() {
    const select = document.getElementById('merge-target-sheet-select');
    if (!select || !appState.template.info) return;
    
    select.innerHTML = '<option value="">-- 选择目标工作表 --</option>';
    appState.template.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
}

function renderSourceFilesList() {
    const listEl = document.getElementById('source-files-list');
    if (!listEl) return;
    
    if (appState.dailyFiles.length === 0) {
        listEl.innerHTML = '<div class="empty-hint">尚未选择清单文件</div>';
        return;
    }
    
    let html = '';
    appState.dailyFiles.forEach((file, index) => {
        const isSelected = appState.selectedSourceFiles ? 
            appState.selectedSourceFiles.includes(index) : true;
        
        html += `
            <div class="source-file-item ${isSelected ? 'selected' : ''}" 
                 onclick="toggleSourceFileSelection(${index})">
                <input type="checkbox" class="file-checkbox" 
                       ${isSelected ? 'checked' : ''} 
                       onclick="event.stopPropagation(); toggleSourceFileSelection(${index})">
                <div class="file-name">${file.name}</div>
                <div class="file-meta">${file.info ? file.info.sheet_count + '个工作表' : '待分析'}</div>
            </div>
        `;
    });
    
    listEl.innerHTML = html;
}

function toggleSourceFileSelection(index) {
    if (!appState.selectedSourceFiles) {
        appState.selectedSourceFiles = appState.dailyFiles.map((_, i) => i);
    }
    
    const idx = appState.selectedSourceFiles.indexOf(index);
    if (idx === -1) {
        appState.selectedSourceFiles.push(index);
    } else {
        appState.selectedSourceFiles.splice(idx, 1);
    }
    
    renderSourceFilesList();
    updateSelectedFileSelect();
    updateSourceSheetSelect();
}

function updateSelectedFileSelect() {
    const select = document.getElementById('selected-file-select');
    const group = document.getElementById('selected-file-info-group');
    
    if (!select || !group) return;
    
    if (!appState.selectedSourceFiles || appState.selectedSourceFiles.length === 0) {
        group.style.display = 'none';
        return;
    }
    
    if (appState.selectedSourceFiles.length === 1) {
        group.style.display = 'none';
        return;
    }
    
    group.style.display = 'flex';
    select.innerHTML = '';
    
    appState.selectedSourceFiles.forEach(index => {
        const file = appState.dailyFiles[index];
        if (file) {
            select.innerHTML += `<option value="${index}">${file.name}</option>`;
        }
    });
    
    if (appState.currentSelectedFileIndex === undefined || appState.currentSelectedFileIndex === null) {
        appState.currentSelectedFileIndex = appState.selectedSourceFiles[0];
    }
    
    select.value = appState.currentSelectedFileIndex;
}

function changeSelectedFile() {
    const select = document.getElementById('selected-file-select');
    appState.currentSelectedFileIndex = parseInt(select.value);
    updateSourceSheetSelect();
    renderPreview('daily');
}

function updateSourceSheetSelect() {
    const select = document.getElementById('source-sheet-select');
    if (!select) return;
    
    if (!appState.selectedSourceFiles || appState.selectedSourceFiles.length === 0) {
        select.innerHTML = '<option value="">-- 请先选择清单文件 --</option>';
        return;
    }
    
    let fileIndex;
    if (appState.currentSelectedFileIndex !== undefined && appState.currentSelectedFileIndex !== null) {
        fileIndex = appState.currentSelectedFileIndex;
    } else {
        fileIndex = appState.selectedSourceFiles[0];
        appState.currentSelectedFileIndex = fileIndex;
    }
    
    const file = appState.dailyFiles[fileIndex];
    
    if (!file || !file.info) {
        select.innerHTML = '<option value="">-- 文件分析中... --</option>';
        return;
    }
    
    select.innerHTML = '<option value="">-- 选择清单工作表 --</option>';
    file.info.sheets.forEach(sheet => {
        select.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
    });
    
    if (file.info.sheets.length > 0) {
        select.value = file.info.sheets[0].name;
        appState.currentSourceSheet = file.info.sheets[0].name;
        updateColumnSelects();
    }
}

function initStep2Enhanced() {
    if (!appState.selectedSourceFiles) {
        appState.selectedSourceFiles = appState.dailyFiles.map((_, i) => i);
    }
    
    renderSourceFilesList();
    updateTargetOptions();
}

let currentPreviewFileIndex = null;
let currentPreviewFileType = null;

function openPreviewModal(fileType, fileIndex = null) {
    currentPreviewFileType = fileType;
    currentPreviewFileIndex = fileIndex;
    
    const modalTitle = document.getElementById('preview-modal-title');
    const sheetSelector = document.getElementById('preview-sheet-selector');
    const sheetSelect = document.getElementById('preview-sheet-select');
    const previewContent = document.getElementById('preview-modal-content');
    
    let fileInfo = null;
    let fileName = '';
    
    if (fileType === 'template') {
        if (!appState.template || !appState.template.info) {
            previewContent.innerHTML = '<div class="empty-preview">模板文件尚未分析，请先选择文件</div>';
            document.getElementById('file-preview-modal').style.display = 'flex';
            return;
        }
        fileInfo = appState.template.info;
        fileName = appState.template.name;
        modalTitle.textContent = `模板文件预览 - ${fileName}`;
    } else if (fileType === 'daily') {
        if (fileIndex === null || !appState.dailyFiles[fileIndex] || !appState.dailyFiles[fileIndex].info) {
            previewContent.innerHTML = '<div class="empty-preview">清单文件尚未分析，请先选择文件</div>';
            document.getElementById('file-preview-modal').style.display = 'flex';
            return;
        }
        fileInfo = appState.dailyFiles[fileIndex].info;
        fileName = appState.dailyFiles[fileIndex].name;
        modalTitle.textContent = `清单文件预览 - ${fileName}`;
    }
    
    if (!fileInfo || !fileInfo.sheets || fileInfo.sheets.length === 0) {
        previewContent.innerHTML = '<div class="empty-preview">文件中没有工作表</div>';
        document.getElementById('file-preview-modal').style.display = 'flex';
        return;
    }
    
    if (fileInfo.sheets.length > 1) {
        sheetSelector.style.display = 'block';
        sheetSelect.innerHTML = '';
        fileInfo.sheets.forEach(sheet => {
            sheetSelect.innerHTML += `<option value="${sheet.name}">${sheet.name} (${sheet.max_row}行)</option>`;
        });
        if (fileInfo.sheets.length > 0) {
            sheetSelect.value = fileInfo.sheets[0].name;
        }
    } else {
        sheetSelector.style.display = 'none';
    }
    
    updatePreviewModalContent();
    
    document.getElementById('file-preview-modal').style.display = 'flex';
}

function closePreviewModal() {
    document.getElementById('file-preview-modal').style.display = 'none';
    currentPreviewFileIndex = null;
    currentPreviewFileType = null;
}

function updatePreviewModalContent() {
    const sheetSelect = document.getElementById('preview-sheet-select');
    const previewContent = document.getElementById('preview-modal-content');
    
    let fileInfo = null;
    let selectedSheetName = null;
    
    if (currentPreviewFileType === 'template') {
        fileInfo = appState.template.info;
    } else if (currentPreviewFileType === 'daily') {
        fileInfo = appState.dailyFiles[currentPreviewFileIndex].info;
    }
    
    if (!fileInfo) {
        previewContent.innerHTML = '<div class="empty-preview">文件信息不存在</div>';
        return;
    }
    
    if (sheetSelect.style.display !== 'none') {
        selectedSheetName = sheetSelect.value;
    } else {
        if (fileInfo.sheets && fileInfo.sheets.length > 0) {
            selectedSheetName = fileInfo.sheets[0].name;
        }
    }
    
    if (!selectedSheetName) {
        previewContent.innerHTML = '<div class="empty-preview">请选择工作表</div>';
        return;
    }
    
    const sheet = fileInfo.sheets.find(s => s.name === selectedSheetName);
    if (!sheet) {
        previewContent.innerHTML = '<div class="empty-preview">工作表不存在</div>';
        return;
    }
    
    let html = `<div style="padding: 10px; font-size: 0.85rem; color: #6c757d; border-bottom: 1px solid #dee2e6;">
        工作表: ${sheet.name} | 共 ${sheet.max_row} 行, ${sheet.max_column} 列
    </div>`;
    
    if (sheet.data_sample && sheet.data_sample.length > 0) {
        html += '<table class="preview-table"><thead><tr>';
        
        if (sheet.headers && sheet.headers.length > 0) {
            sheet.headers.forEach(h => {
                html += `<th>${h.value}</th>`;
            });
        } else {
            const firstRow = sheet.data_sample[0];
            Object.keys(firstRow).forEach(col => {
                html += `<th>${col}</th>`;
            });
        }
        
        html += '</tr></thead><tbody>';
        
        sheet.data_sample.forEach(rowData => {
            html += '<tr>';
            if (sheet.headers && sheet.headers.length > 0) {
                sheet.headers.forEach(h => {
                    const cell = rowData[h.column] || {};
                    html += `<td>${cell.value !== undefined ? cell.value : ''}</td>`;
                });
            } else {
                Object.values(rowData).forEach(cell => {
                    html += `<td>${cell.value !== undefined ? cell.value : ''}</td>`;
                });
            }
            html += '</tr>';
        });
        
        html += '</tbody></table>';
        
        if (sheet.max_row > sheet.data_sample.length + 1) {
            html += `<div style="padding: 10px; text-align: center; color: #6c757d; font-size: 0.85rem;">
                ... 还有 ${sheet.max_row - sheet.data_sample.length - 1} 行
            </div>`;
        }
    } else {
        html += '<div class="empty-preview">该工作表暂无数据预览</div>';
    }
    
    previewContent.innerHTML = html;
}

async function previewFile(type) {
    if (type === 'template') {
        if (!appState.template || !appState.template.path) {
            showNotification('请先选择模板文件', 'error');
            return;
        }
        
        if (!appState.template.info) {
            showNotification('正在分析文件...', 'info');
            const fileInfo = await analyzeExcelFile(appState.template.path);
            if (fileInfo) {
                appState.template.info = fileInfo;
            } else {
                showNotification('文件分析失败', 'error');
                return;
            }
        }
        
        openPreviewModal('template');
    }
}

async function previewDailyFile(index) {
    if (!appState.dailyFiles[index]) {
        showNotification('文件不存在', 'error');
        return;
    }
    
    const file = appState.dailyFiles[index];
    
    if (!file.info) {
        showNotification('正在分析文件...', 'info');
        const fileInfo = await analyzeExcelFile(file.path);
        if (fileInfo) {
            appState.dailyFiles[index].info = fileInfo;
        } else {
            showNotification('文件分析失败', 'error');
            return;
        }
    }
    
    openPreviewModal('daily', index);
}

function triggerFileInput(type) {
    if (type === 'template') {
        document.getElementById('template-file-input').click();
    } else if (type === 'daily') {
        document.getElementById('daily-file-input').click();
    }
}
