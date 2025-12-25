// 自动更新模块
window.updater = {
    isUpdating: false,

    /**
     * 版本号比较
     * @param {string} v1 新版本
     * @param {string} v2 旧版本
     * @returns {number} 1: v1>v2, -1: v1<v2, 0: equal
     */
    compareVersions: function(v1, v2) {
        if (!v1 || !v2) return 0;
        const p1 = v1.split('.').map(Number);
        const p2 = v2.split('.').map(Number);
        for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
            const n1 = p1[i] || 0;
            const n2 = p2[i] || 0;
            if (n1 > n2) return 1;
            if (n1 < n2) return -1;
        }
        return 0;
    },

    /**
     * 检查更新
     * @param {string} currentNasPath 当前NAS根目录
     */
    check: async function(currentNasPath) {
        if (this.isUpdating) return;
        if (!window.serverIO || !window.serverIO.isNodeEnabled) return;

        try {
            const fs = require('fs');
            const path = require('path');
            
            // 定义更新源目录：NAS/library/com.team.assets
            // 修复：如果 currentNasPath 已经包含了 library，则不再重复拼接
            // 移除尾部斜杠进行判断
            const normalizedPath = currentNasPath.replace(/[\\/]+$/, '');
            let updateDir;
            if (/[\\/]library$/i.test(normalizedPath)) {
                updateDir = path.join(currentNasPath, 'com.team.assets');
            } else {
                updateDir = path.join(currentNasPath, 'library', 'com.team.assets');
            }
            
            // 实例化 CSInterface (确保可用)
            const cs = new CSInterface();
            const localPath = cs.getSystemPath(SystemPath.EXTENSION);
            // 不再强制 normalize，保持 CEP 返回的格式 (通常是 / 分隔)
            // localPath = path.normalize(localPath);
            
            const remotePkgPath = path.join(updateDir, 'package.json');
            const localPkgPath = path.join(localPath, 'package.json');

            // 1. 检查远程是否存在更新包
            if (!fs.existsSync(remotePkgPath)) {
                // 也可以默默忽略，或者在控制台输出
                console.log("[Updater] No update package found at:", remotePkgPath);
                return;
            }

            // 2. 读取版本信息
            const remotePkg = JSON.parse(fs.readFileSync(remotePkgPath, 'utf8'));
            const localPkg = JSON.parse(fs.readFileSync(localPkgPath, 'utf8'));

            console.log(`[Updater] Local: ${localPkg.version} | Remote: ${remotePkg.version}`);

            // 3. 比较版本
            if (this.compareVersions(remotePkg.version, localPkg.version) > 0) {
                // 发现新版本 - 显示自定义弹窗
                this.showUpdateModal(remotePkg, updateDir, localPath);
            }
        } catch(e) {
            console.error("[Updater] Check failed:", e);
        }
    },

    /**
     * 显示更新弹窗
     */
    showUpdateModal: function(remotePkg, updateDir, localPath) {
        const modal = document.getElementById('updatePromptModal');
        const verEl = document.getElementById('updateVersion');
        const descEl = document.getElementById('updateDesc');
        const btnNow = document.getElementById('btnUpdateNow');
        const btnLater = document.getElementById('btnUpdateLater');

        if (!modal) return;

        verEl.innerText = `v${remotePkg.version}`;
        // 使用 description 字段，如果没有则显示默认文案
        descEl.innerText = remotePkg.description || '懒得写了，反正更新了一些内容';

        // 绑定事件 (先解绑避免重复)
        const newBtnNow = btnNow.cloneNode(true);
        btnNow.parentNode.replaceChild(newBtnNow, btnNow);
        
        const newBtnLater = btnLater.cloneNode(true);
        btnLater.parentNode.replaceChild(newBtnLater, btnLater);

        newBtnNow.onclick = () => {
            modal.style.display = 'none';
            this.performUpdate(updateDir, localPath);
        };

        newBtnLater.onclick = () => {
            modal.style.display = 'none';
        };

        modal.style.display = 'flex';
    },

    /**
     * 执行更新
     */
    performUpdate: async function(src, dest) {
        this.isUpdating = true;
        const fse = require('fs-extra'); // 依赖 fs-extra
        const path = require('path');
        
        // 显示全屏遮罩
        this.showLoading("正在下载更新文件，请勿关闭...");

        try {
            console.log(`[Updater] Source: ${src}`);
            console.log(`[Updater] Dest: ${dest}`);
            
            // 使用内容复制模式，而不是直接覆盖整个文件夹
            // 这能避免 "Cannot overwrite non-directory" 错误
            await this.copyFolderContent(src, dest);

            this.showLoading("更新完成！正在重启插件...", true);
            
            // 延迟一秒让用户看清
            setTimeout(() => {
                // 刷新插件
                window.location.reload(); 
            }, 1500);

        } catch(e) {
            console.error("[Updater] Update failed:", e);
            this.showError("更新失败: " + e.message);
            this.isUpdating = false;
        }
    },

    /**
     * 逐个复制文件夹内容 (更稳健)
     */
    copyFolderContent: async function(src, dest) {
        const fse = require('fs-extra');
        const path = require('path');
        
        // 确保目标目录存在
        await fse.ensureDir(dest);
        
        // 读取源目录列表
        const items = await fse.readdir(src);
        
        for (const item of items) {
            // 排除特定文件/文件夹
            if (item === '.git' || item === 'node_modules') continue;
            
            const srcItem = path.join(src, item);
            const destItem = path.join(dest, item);
            
            // 递归复制
            await fse.copy(srcItem, destItem, { 
                overwrite: true,
                errorOnExist: false
            });
        }
    },

    // 简单的 UI 辅助
    showLoading: function(text, isSuccess = false) {
        let modal = document.getElementById('updateLoadingModal');
        if (!modal) {
            // 动态创建一个专用的更新 Loading Modal
            modal = document.createElement('div');
            modal.id = 'updateLoadingModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '9999';
            modal.innerHTML = `
                <div class="modal" style="width: 300px; text-align: center; padding: 30px;">
                    <div id="updateSpinner" style="font-size: 24px; margin-bottom: 15px;">⏳</div>
                    <div id="updateText" style="color: var(--text-main); font-size: 14px;"></div>
                </div>
            `;
            document.body.appendChild(modal);
        }
        
        const spinner = modal.querySelector('#updateSpinner');
        spinner.innerText = isSuccess ? '✅' : '⏳';
        modal.querySelector('#updateText').innerText = text;
        modal.style.display = 'flex';
    },

    showError: function(text) {
        this.showLoading(text);
        const modal = document.getElementById('updateLoadingModal');
        const spinner = modal.querySelector('#updateSpinner');
        if (spinner) spinner.innerText = '❌';
        
        // 3秒后关闭
        setTimeout(() => {
            if (modal) modal.style.display = 'none';
        }, 3000);
    }
};