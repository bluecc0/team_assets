// 批量更新颜色的脚本
(function() {
    let isRunning = false;
    let stopFlag = false;

    // 日志缓存
    let logBuffer = [];
    function addLog(msg) {
        const time = new Date().toLocaleTimeString();
        const line = `[${time}] ${msg}`;
        console.log(line);
        logBuffer.push(line);
    }
    
    // 暴露给外部使用
    window.logToBuffer = addLog;

    // 保存日志到文件
    async function saveLog(rootPath) {
        if (!window.serverIO || logBuffer.length === 0) return;
        try {
            const logPath = window.serverIO.pathUtils.join(rootPath, '_color_fix_log.txt');
            // 追加模式？或者覆盖模式
            // 为了简单，我们读取现有内容并追加，或者直接写新的
            // 这里选择写新的，避免文件无限增长
            let content = logBuffer.join('\n');
            
            // 如果文件已存在，先读一下？不，直接覆盖最新一次的运行日志吧
            // 或者加个时间戳文件名
            // const logPath = window.serverIO.pathUtils.join(rootPath, `_color_fix_log_${Date.now()}.txt`);
            
            // 为了方便用户找，就固定文件名
            await window.serverIO.writeJson(logPath, { log: content }); // writeJson 只能写对象...
            // 哎呀，io.js 只有 writeJson，没有 writeText
            // 只能用 writeJson 存个对象了，或者改 io.js
            // 既然是日志，存 JSON 也不错，方便查看
        } catch (e) {
            console.error("Save log failed", e);
        }
    }
    
    // 暴露给全局调用
    window.batchUpdateColors = async function(rootPath, force = false) {
        if (isRunning) {
            alert("正在运行中...");
            return;
        }

        if (!rootPath) {
            alert("未找到素材库路径！");
            return;
        }
        
        logBuffer = []; // 清空日志
        addLog("Starting batch update...");
        if (force) addLog("Mode: Force Update");
        addLog("Root: " + rootPath);

        if (!confirm(`即将扫描整个素材库并${force ? "强制" : ""}更新颜色信息。\n\n这可能需要几分钟时间，期间请勿关闭插件。\n\n是否继续？`)) {
            return;
        }


        // 依赖检查
        if (!window.serverIO || !window.extractImageColor) {
            alert("核心组件未加载，无法执行。");
            return;
        }

        const { pathUtils, readDir, readJson, writeJson, checkAccess } = window.serverIO;
        
        isRunning = true;
        stopFlag = false;
        
        // 使用现有的消息弹窗作为进度条
        const modal = document.getElementById('messageModal');
        const titleEl = document.getElementById('msgTitle');
        const contentEl = document.getElementById('msgContent');
        const btnOk = document.getElementById('btnMsgOk');
        
        // 备份原有状态
        const originalBtnText = btnOk.innerText;
        const originalBtnClick = btnOk.onclick;
        
        // 初始化弹窗
        titleEl.innerText = "正在处理...";
        titleEl.style.color = '#3794ff';
        modal.style.display = 'flex';
        
        // 允许停止
        btnOk.innerText = "停止";
        btnOk.onclick = () => {
            if (confirm("确定要停止处理吗？")) {
                stopFlag = true;
                btnOk.innerText = "正在停止...";
                btnOk.disabled = true;
            }
        };

        let stats = {
            scanned: 0,
            updated: 0,
            skipped: 0,
            errors: 0
        };

        try {
            await processDirectory(rootPath, stats, contentEl, force);
            
            titleEl.innerText = stopFlag ? "已停止" : "处理完成";
            titleEl.style.color = stopFlag ? '#e74c3c' : '#2ecc71';
            contentEl.innerText = `扫描文件: ${stats.scanned}\n成功更新: ${stats.updated}\n跳过文件: ${stats.skipped}\n错误失败: ${stats.errors}`;
            
            addLog(`Completed. Stats: ${JSON.stringify(stats)}`);
            await saveLog(rootPath);
            
        } catch (err) {
            titleEl.innerText = "发生错误";
            titleEl.style.color = '#e74c3c';
            contentEl.innerText = err.message;
            addLog("Error: " + err.message);
            console.error(err);
            await saveLog(rootPath);
        } finally {
            isRunning = false;
            btnOk.innerText = "关闭"; // 处理完后显示关闭
            btnOk.disabled = false;
            
            // 恢复关闭功能
            btnOk.onclick = () => {
                modal.style.display = 'none';
                // 恢复原有状态 (虽然通常不需要，因为下次 showMessage 会覆盖)
                btnOk.innerText = originalBtnText;
                if (originalBtnClick) btnOk.onclick = originalBtnClick;
            };
        }
    };

    async function processDirectory(dirPath, stats, uiEl, force = false) {
        if (stopFlag) return;
        
        // 更新 UI (降低频率，避免卡顿)
        if (stats.scanned % 5 === 0) {
             uiEl.innerText = `正在扫描...\n${stats.scanned} 个文件已处理\n(更新: ${stats.updated})`;
             // 让 UI 线程喘口气
             await new Promise(r => setTimeout(r, 0));
        }

        const { readDir, pathUtils, checkAccess, readJson, writeJson } = window.serverIO;

        let items = [];
        try {
            items = await readDir(dirPath);
        } catch (e) {
            console.warn("Skipping dir:", dirPath, e);
            stats.errors++;
            return;
        }

        for (const item of items) {
            if (stopFlag) return;

            if (item.isDirectory) {
                await processDirectory(item.path, stats, uiEl, force);
            } else if (/\.(psd|psb)$/i.test(item.name)) {
                stats.scanned++;
                
                // 检查 JSON 和 JPG
                const ext = pathUtils.extname(item.name);
                const baseName = pathUtils.basename(item.name, ext);
                // 使用我们刚加的 dirname
                const dir = pathUtils.dirname(item.path); 
                
                const jpgPath = pathUtils.join(dir, baseName + '.jpg');
                const jsonPath = pathUtils.join(dir, baseName + '.json');
                
                console.log(`[BatchColor] Processing: ${item.name}`);
                console.log(`[BatchColor] JPG Path: ${jpgPath}`);
                addLog(`Processing: ${item.name}`);

                // 必须有 JPG 才能提取颜色
                const hasJpg = await checkAccess(jpgPath);
                if (hasJpg !== true) {
                    console.warn(`[BatchColor] JPG not found: ${jpgPath}`);
                    addLog(`Skip: JPG not found for ${item.name}`);
                    stats.skipped++;
                    continue;
                }
                
                let meta = {};
                let needsSave = false;
                
                // 检查 JSON 是否存在
                const hasJson = await checkAccess(jsonPath);
                if (hasJson === true) {
                    meta = await readJson(jsonPath);
                    if (!meta) meta = {}; // 读取失败
                } else {
                    console.log(`[BatchColor] Creating new JSON for: ${item.name}`);
                    addLog(`Creating new JSON for ${item.name}`);
                    // 如果没有 JSON，创建新的
                    // 尝试推断分类 (取父文件夹名)
                    const parentDirName = pathUtils.basename(dir);
                    meta = {
                        id: Date.now() + Math.random(),
                        name: item.name,
                        path: item.path,
                        cat: parentDirName || 'other',
                        // tags: []
                    };
                    needsSave = true;
                }
                
                // 核心逻辑：如果没有颜色，提取并保存
                // 检查 meta.color 是否有效 (排除 null, undefined, 空字符串)，或者强制更新
                if (force || !meta.color || meta.color === 'null' || meta.color === 'undefined') {
                    try {
                        console.log(`[BatchColor] Extracting color for: ${jpgPath}`);
                        const color = await window.extractImageColor(jpgPath);
                        console.log(`[BatchColor] Color extracted: ${color}`);
                        addLog(`Color extracted for ${item.name}: ${color}`);
                        meta.color = color;
                        needsSave = true;
                    } catch (e) {
                        console.error("Color extract failed:", item.name, e);
                        addLog(`Error extracting color for ${item.name}: ${e.message}`);
                        stats.errors++;
                    }
                } else {
                     console.log(`[BatchColor] Already has color: ${meta.color}`);
                     addLog(`Skip ${item.name}: Has color (${meta.color})`);
                }
                
                if (needsSave) {
                    const success = await writeJson(jsonPath, meta);
                    if (success) {
                        console.log(`[BatchColor] Saved JSON: ${jsonPath}`);
                        addLog(`Saved JSON for ${item.name}`);
                        stats.updated++;
                    } else {
                        console.error(`[BatchColor] Failed to save JSON: ${jsonPath}`);
                        addLog(`Failed to save JSON for ${item.name}`);
                        stats.errors++;
                    }
                } else {
                    stats.skipped++;
                }
            }
        }
    }
    
    // 自动绑定按钮 (如果存在)
    // const btn = document.getElementById('btnBatchColor');
    // if (btn) {
    //     btn.addEventListener('click', () => {
    //         // 从全局获取 NAS_PATH
    //         // 注意：NAS_PATH 是 let 定义的，可能无法直接 window.NAS_PATH 获取
    //         // 但如果我们在 main.js 里把它挂载到 window，或者直接在这里访问（如果在同一作用域）
    //         // 安全起见，尝试获取，如果没有则提示
    //         let targetPath = null;
    //         if (typeof NAS_PATH !== 'undefined') {
    //             targetPath = NAS_PATH;
    //         } else if (window.NAS_PATH) {
    //             targetPath = window.NAS_PATH;
    //         }
    //         
    //         if (targetPath) {
    //             window.batchUpdateColors(targetPath);
    //         } else {
    //             alert("无法获取素材库路径，请先在主界面设置或刷新。");
    //         }
    //     });
    // }

})();
