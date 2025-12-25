// 初始化 CSInterface
const csInterface = new CSInterface();

// === 修复输入法焦点问题 (CEP 常见 Bug) ===
// 强制让输入框在点击时获取真正的系统焦点
window.addEventListener('click', (e) => {
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        // 延迟触发 focus，确保在 CEP 内部事件处理完后执行
        setTimeout(() => {
            target.focus();
        }, 200);
    }
}, true);
// ========================================

// 配置常量
// 移除末尾可能的反斜杠，避免 join 时产生双斜杠
let NAS_PATH = '\\\\192.168.150.52\\素材库\\library'; 
window.NAS_PATH = NAS_PATH; // 暴露给外部脚本使用 

// === 缩略图缓存管理器 ===
const ThumbnailCache = {
    cacheDir: null,
    maxSize: 2 * 1024 * 1024 * 1024, // 2GB
    initPromise: null,
    downloading: new Set(),

    async init() {
        if (this.initPromise) return this.initPromise;
        
        this.initPromise = (async () => {
            if (!window.serverIO || !window.serverIO.isNodeEnabled) return false;
            
            const { pathUtils, getHomeDir, createDir } = window.serverIO;
            const home = getHomeDir();
            if (!home) return false;
            
            // C:\Users\xxx\AppData\Local\Temp\CEP_Asset_Cache
            const tempDir = pathUtils.join(home, 'AppData', 'Local', 'Temp');
            this.cacheDir = pathUtils.join(tempDir, 'CEP_Asset_Cache');
            
            await createDir(this.cacheDir);
            
            // 每次启动时检查一次配额 (不阻塞启动)
            this.checkQuota(); 
            
            console.log("ThumbnailCache initialized at:", this.cacheDir);
            return true;
        })();
        
        return this.initPromise;
    },

    // 获取缓存路径，如果不存在则返回 NAS 路径并触发后台下载
    get(nasPath) {
        // 如果没有初始化或不可用，直接返回原路径
        if (!this.cacheDir || !window.serverIO.isNodeEnabled) return nasPath;
        
        const { pathUtils, exists } = window.serverIO;
        
        // 生成缓存文件名: basename + "_" + simpleHash(fullPath)
        const ext = pathUtils.extname(nasPath);
        const name = pathUtils.basename(nasPath, ext);
        const hash = this.simpleHash(nasPath);
        const cacheFileName = `${name}_${hash}${ext}`;
        const cachePath = pathUtils.join(this.cacheDir, cacheFileName);
        
        if (exists(cachePath)) {
            return cachePath;
        } else {
            // 后台下载
            this.triggerDownload(nasPath, cachePath);
            return nasPath;
        }
    },
    
    async triggerDownload(src, dest) {
        if (this.downloading.has(src)) return;
        this.downloading.add(src);
        
        try {
            const success = await window.serverIO.copyFile(src, dest);
            if (success) {
                // 下载成功
                // console.log("Cached:", src);
            }
        } catch (e) {
            console.error("Cache download failed:", e);
        } finally {
            this.downloading.delete(src);
        }
    },
    
    async checkQuota() {
        try {
             const { getFolderSize, readDir, getFileStats, deleteFile } = window.serverIO;
             const size = await getFolderSize(this.cacheDir);
             if (size > this.maxSize) {
                 console.log(`Cache size ${size} exceeds limit ${this.maxSize}, cleaning up...`);
                 const files = await readDir(this.cacheDir);
                 
                 // 获取所有文件的详细信息
                 const statsPromises = files.map(async f => {
                     const s = await getFileStats(f.path);
                     return { path: f.path, mtime: s ? s.mtime : new Date(), size: s ? s.size : 0 };
                 });
                 
                 let fileStats = await Promise.all(statsPromises);
                 // 按时间升序（旧在前）
                 fileStats.sort((a, b) => new Date(a.mtime) - new Date(b.mtime));
                 
                 let deletedSize = 0;
                 let targetSize = this.maxSize * 0.7; // 清理到 70%
                 
                 for (const file of fileStats) {
                     if (size - deletedSize <= targetSize) break;
                     await deleteFile(file.path);
                     deletedSize += file.size;
                 }
                 console.log(`Cleanup finished. Deleted ${deletedSize} bytes.`);
             }
        } catch (e) {
            console.error("Quota check failed:", e);
        }
    },

    async getSize() {
        if (!this.cacheDir || !window.serverIO.isNodeEnabled) return 0;
        try {
            return await window.serverIO.getFolderSize(this.cacheDir);
        } catch (e) {
            console.error("Failed to get cache size:", e);
            return 0;
        }
    },

    async clearAll() {
        if (!this.cacheDir || !window.serverIO.isNodeEnabled) return false;
        try {
            const { readDir, deleteFile } = window.serverIO;
            const files = await readDir(this.cacheDir);
            for (const f of files) {
                await deleteFile(f.path);
            }
            return true;
        } catch (e) {
            console.error("Failed to clear cache:", e);
            return false;
        }
    },
    
    simpleHash(str) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = (hash << 5) - hash + char;
            hash |= 0; 
        }
        return (hash >>> 0).toString(16); 
    }
};

// 立即启动初始化
ThumbnailCache.init();

// 辅助：显示自定义消息弹窗
function showMessage(title, content, isError = false, duration = 0) {
    const modal = document.getElementById('messageModal');
    const titleEl = document.getElementById('msgTitle');
    const contentEl = document.getElementById('msgContent');
    const btnOk = document.getElementById('btnMsgOk');
    const footer = modal.querySelector('.modal-footer');
    
    titleEl.innerText = title;
    titleEl.style.color = isError ? '#e74c3c' : '#ccc';
    contentEl.innerText = content; // 或者 innerHTML 支持换行
    modal.style.display = 'flex';
    
    // 确保只绑定一次
    btnOk.onclick = () => {
        modal.style.display = 'none';
    };

    if (duration > 0) {
        // 如果是自动关闭，隐藏底部按钮区域
        if (footer) footer.style.display = 'none';
        
        setTimeout(() => {
            modal.style.display = 'none';
            // 恢复显示，以免影响下次调用
            if (footer) footer.style.display = 'flex';
        }, duration);
    } else {
        // 正常模式，确保按钮显示
        if (footer) footer.style.display = 'flex';
    }
}

// 辅助：标准化路径 (移除多余的斜杠，并为 JSX 准备安全的路径)
function normalizePathForJsx(p) {
    if (!p) return "";
    
    // 1. 基础清理
    let normalized = p.trim();
    
    // 2. 统一转换为正斜杠 / (Photoshop JSX 支持正斜杠，且避免转义问题)
    normalized = normalized.replace(/\\/g, '/');
    
    // 3. 处理重复斜杠 (保留开头的双斜杠用于 UNC 路径)
    const isUnc = normalized.startsWith('//');
    normalized = normalized.replace(/\/+/g, '/');
    if (isUnc) {
        normalized = '/' + normalized; // 恢复开头的双斜杠
    }
    
    return normalized;
}

// DOM 元素
const connectionStatus = document.getElementById('connectionStatus');
const serverInfo = document.getElementById('serverInfo');
serverInfo.style.cursor = 'pointer';
serverInfo.title = '点击重新定位素材库路径';
serverInfo.addEventListener('click', () => {
    // 调用宿主脚本选择文件夹
    csInterface.evalScript('selectFolder()', (result) => {
        if (result && result !== 'undefined' && result !== '') {
            // 更新路径
            // 处理路径分隔符，确保是 Windows 格式
            NAS_PATH = result; // .replace(/\//g, '\\');
            window.NAS_PATH = NAS_PATH;
            console.log("Updated NAS Path:", NAS_PATH);
            
            // 立即重新检测
            serverInfo.innerText = `正在检测空间...`;
            checkNetwork();
        }
    });
});

// 启动自动更新检查 (延迟一点执行，避免阻塞 UI 初始化)
setTimeout(() => {
    if (window.updater) {
        window.updater.check(NAS_PATH);
    }
}, 2000);

// === 模拟数据 (已弃用) ===
const mockAssets = [];

const grid = document.getElementById('grid');
const searchInput = document.getElementById('searchInput');
const tabs = document.querySelectorAll('.tab'); // 已废弃，但保留引用防止报错，或者直接移除相关逻辑
const itemCount = document.getElementById('itemCount');

// === 导航数据结构 ===
let CATEGORY_HIERARCHY = {
    "李宁O2O": {
        "全部": [], // 特殊处理：显示李宁O2O下所有
        "朋友圈": ["9宫格", "6宫格", "4宫格", "其他"],
        "社群": [],
        "分享图": [],
        "问一问": [],
        "直播": ["海报", "分享图"]
    },
    "李宁官网": {
        "抽奖": ["9宫格", "娃娃机", "砸金蛋", "扭蛋机", "老虎机"]
    }
};

// 加载外部分类配置
async function loadCategoryConfig() {
    try {
        if (!window.serverIO || !window.serverIO.isNodeEnabled) return;
        
        const extensionRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
        // categories.json 在 client 目录下
        const configPath = window.serverIO.pathUtils.join(extensionRoot, 'client', 'categories.json');
        
        // 检查文件是否存在
        const exists = await window.serverIO.checkAccess(configPath);
        if (exists === true) {
            const data = await window.serverIO.readJson(configPath);
            if (data) {
                CATEGORY_HIERARCHY = data;
                console.log("Loaded category config from JSON:", configPath);
            }
        } else {
            console.log("Category config not found, using default.");
        }
    } catch (e) {
        console.error("Failed to load category config:", e);
    }
}

// 当前导航状态
let currentL1 = null;
let currentL2 = null;
let currentL3 = null;

// 初始化导航
function initNavigation() {
    // 确保有分类数据
    const l1Keys = Object.keys(CATEGORY_HIERARCHY);
    if (l1Keys.length === 0) {
        console.warn("Category hierarchy is empty!");
        return;
    }

    // 如果当前选中的 L1 不在新的配置中，重置为第一个
    if (!currentL1 || !CATEGORY_HIERARCHY[currentL1]) {
        currentL1 = l1Keys[0];
    }

    renderNavLevel1();
    selectL1(currentL1);
}

// 渲染一级导航
function renderNavLevel1() {
    const container = document.getElementById('navLevel1');
    container.innerHTML = '';
    
    Object.keys(CATEGORY_HIERARCHY).forEach(key => {
        const el = document.createElement('div');
        el.className = `nav-item-l1 ${key === currentL1 ? 'active' : ''}`;
        el.innerText = key;
        el.onclick = () => selectL1(key);
        container.appendChild(el);
    });
}

// 选择一级导航
function selectL1(key) {
    currentL1 = key;
    renderNavLevel1(); // 更新高亮
    
    // 默认选中二级分类的第一个 (通常是"全部"或者具体分类)
    const l2Keys = Object.keys(CATEGORY_HIERARCHY[key]);
    const defaultL2 = l2Keys.length > 0 ? l2Keys[0] : null;
    selectL2(defaultL2);
}

// 渲染二级导航
function renderNavLevel2() {
    const container = document.getElementById('navLevel2');
    container.innerHTML = '';
    
    if (!currentL1 || !CATEGORY_HIERARCHY[currentL1]) return;

    const l2Keys = Object.keys(CATEGORY_HIERARCHY[currentL1]);
    l2Keys.forEach(key => {
        const el = document.createElement('div');
        el.className = `nav-item-l2 ${key === currentL2 ? 'active' : ''}`;
        el.innerText = key;
        el.onclick = () => selectL2(key);
        container.appendChild(el);
    });
}

// 选择二级导航
function selectL2(key) {
    currentL2 = key;
    renderNavLevel2(); // 更新高亮
    
    // 检查是否有三级分类
    const l3Items = CATEGORY_HIERARCHY[currentL1][currentL2] || [];
    // 默认不选中三级分类 (或者选中"全部"如果需要的话，这里设为 null 代表显示二级分类下的聚合)
    selectL3(null); 
}

// 渲染三级导航
function renderNavLevel3() {
    const container = document.getElementById('navLevel3');
    container.innerHTML = '';
    
    if (!currentL1 || !currentL2) return;
    
    const l3Items = CATEGORY_HIERARCHY[currentL1][currentL2] || [];
    
    // 如果没有三级分类，隐藏容器 (CSS :empty 已处理，但这里清空即可)
    if (l3Items.length === 0) return;

    // 添加 "全部" 选项到三级导航? 
    // 用户没明确说三级有"全部"，但通常逻辑上如果选了二级，就是全看。
    // 如果点了具体的9宫格，就只看9宫格。
    // 我们可以加一个隐式的 "全部" 状态，当 currentL3 为 null 时即为全部。
    // 为了 UI 友好，我们显示一个 "全部" 标签
    const allEl = document.createElement('div');
    allEl.className = `nav-item-l3 ${currentL3 === null ? 'active' : ''}`;
    allEl.innerText = "全部";
    allEl.onclick = () => selectL3(null);
    container.appendChild(allEl);

    l3Items.forEach(item => {
        const el = document.createElement('div');
        el.className = `nav-item-l3 ${item === currentL3 ? 'active' : ''}`;
        el.innerText = item;
        el.onclick = () => selectL3(item);
        container.appendChild(el);
    });
}

// 选择三级导航
function selectL3(key) {
    currentL3 = key;
    renderNavLevel3(); // 更新高亮
    
    // 触发加载数据
    loadAssetsForCurrentSelection();
}

// === 核心功能 ===

// 真实数据列表
let realAssets = [];

// 辅助：递归扫描目录
async function scanRecursive(dirPath, currentDepth = 0, maxDepth = 3) {
    if (currentDepth > maxDepth) return [];
    try {
        const items = await window.serverIO.readDir(dirPath);
        let results = [];
        
        // 1. 获取当前目录下的文件 (保留 dir 属性)
        const files = items.filter(f => !f.isDirectory).map(f => ({ ...f, dir: dirPath }));
        results = results.concat(files);
        
        // 2. 获取子目录并递归
        const subDirs = items.filter(f => f.isDirectory);
        if (subDirs.length > 0) {
            const subResults = await Promise.all(
                subDirs.map(sub => scanRecursive(sub.path, currentDepth + 1, maxDepth))
            );
            results = results.concat(subResults.flat());
        }
        
        return results;
    } catch (e) {
        // console.warn(`Scan error at ${dirPath}:`, e); // 忽略部分权限错误或空文件夹
        return [];
    }
}

// 加载当前选定路径的资源
async function loadAssetsForCurrentSelection() {
    if (!window.serverIO || !window.serverIO.isNodeEnabled) return;
    
    itemCount.innerText = '正在加载...';
    grid.innerHTML = '<div style="color:#999; text-align:center; padding:40px;">加载中...</div>';
    
    try {
        const { pathUtils, readDir, checkAccess } = window.serverIO;
        
        // 1. 构建目标路径
        // 基础路径: NAS_PATH / L1 (NAS_PATH 已包含 library)
        let realL1 = currentL1;
        if (currentL1 === 'AI 提示词') {
            realL1 = 'Prompt';
        }
        let targetPath = pathUtils.join(NAS_PATH, realL1);
        
        // 递归深度策略
        let maxDepth = 3; 
        
        if (currentL2 && currentL2 !== '全部') {
            targetPath = pathUtils.join(targetPath, currentL2);
            // 如果选中了二级分类，基础深度减小
            maxDepth = 2;
        }
        
        if (currentL3) {
            targetPath = pathUtils.join(targetPath, currentL3);
            // 如果选中了三级分类，需要支持日期子文件夹 (e.g. 9宫格/202312/xxx.psd)
            // 增加扫描深度以确保包含子文件夹
            maxDepth = 3; 
        }
        
        console.log(`Loading assets from: ${targetPath} (Depth: ${maxDepth})`);
        
        // 2. 检查路径是否存在
        const exists = await checkAccess(targetPath);
        if (exists !== true) {
            console.warn(`Path not found: ${targetPath}, treating as empty.`);
            grid.innerHTML = '<div style="color:#666; text-align:center; padding:40px;">暂无数据</div>';
            itemCount.innerText = '0 个项目';
            return;
        }
        
        // 3. 扫描文件
        let allFiles = [];
        
        // 并行执行：扫描文件 + 获取磁盘空间
        // 注意：getDiskFreeSpace 只需执行一次，对根目录或 NAS_PATH 执行
        const diskPromise = window.serverIO.getDiskFreeSpace(NAS_PATH);
        
        // 特殊处理 "全部"：如果 L2 是全部，我们需要递归扫描 L1 下的所有文件夹
        // 但要注意不要扫描太深，或者排除非相关文件夹
        // 这里的逻辑：currentL2 === '全部' 时，targetPath 是 L1，maxDepth 是 3，会涵盖所有子目录
        
        allFiles = await scanRecursive(targetPath, 0, maxDepth);
        
        // 等待磁盘检查完成 (不阻塞文件扫描太久，但这里是 await)
        // 更新 UI 显示可用空间
        diskPromise.then(freeBytes => {
            if (freeBytes !== -1) {
                const freeStr = window.serverIO.formatSize(freeBytes);
                // 更新到状态栏 (serverInfo)
                const serverInfo = document.getElementById('serverInfo');
                if (serverInfo) {
                    // 简化显示：不再显示具体路径，只显示剩余空间
                    serverInfo.innerText = `剩余空间: ${freeStr}`;
                    // 悬停时显示完整路径
                    serverInfo.title = `点击重新定位素材库路径\n当前路径: ${NAS_PATH}\n剩余空间: ${freeStr}`;
                }
            }
        });
        
        // 4. 筛选文件
        let targetFiles = [];
        const isAiCategory = currentL1 === 'AI 提示词';
        
        if (isAiCategory) {
             // AI 提示词：读取图片文件
             targetFiles = allFiles.filter(f => !f.isDirectory && /\.(png|jpg|jpeg|webp)$/i.test(f.name));
        } else {
             // 默认模式：筛选 .psd / .psb
             targetFiles = allFiles.filter(f => !f.isDirectory && /\.(psd|psb)$/i.test(f.name));
        }
        
        // 5. 构建资源对象 (并行)
        const potentialAssets = await Promise.all(targetFiles.map(async (file, index) => {
            const ext = pathUtils.extname(file.name);
            const baseName = pathUtils.basename(file.name, ext);
            // 确保 dir 路径正确
            const currentDir = file.dir || (file.path ? require('path').dirname(file.path) : targetPath);
            
            let jpgPath, jsonPath, hasJpg, jsonContent, fileStats;

            if (isAiCategory) {
                // AI 模式：图片本身就是缩略图
                jpgPath = file.path;
                jsonPath = pathUtils.join(currentDir, baseName + '.json');
                hasJpg = true; // 自身就是图片
                
                // 并行获取 JSON 和 Stats
                [jsonContent, fileStats] = await Promise.all([
                    checkAccess(jsonPath).then(exists => exists === true ? window.serverIO.readJson(jsonPath) : null),
                    window.serverIO.getFileStats(file.path)
                ]);

            } else {
                // PSD 模式
                jpgPath = pathUtils.join(currentDir, baseName + '.jpg');
                jsonPath = pathUtils.join(currentDir, baseName + '.json');
                
                [hasJpg, jsonContent, fileStats] = await Promise.all([
                    checkAccess(jpgPath),
                    checkAccess(jsonPath).then(exists => exists === true ? window.serverIO.readJson(jsonPath) : null),
                    window.serverIO.getFileStats(file.path)
                ]);
            }

            // 过滤规则：必须有同名 JPG 才入库 (AI 模式下忽略此检查，因为 hasJpg 已经是 true)
            if (hasJpg !== true) return null;
            
            // 获取上一级目录名称作为分类标识
            const parentDirName = window.serverIO.isNodeEnabled ? 
                window.serverIO.pathUtils.basename(currentDir) : 'Asset';
            
            let meta = { cat: 'other', tags: [] };
            if (jsonContent) {
                meta = { ...meta, ...jsonContent };
            } else {
                meta.cat = parentDirName;
            }
            
            const sizeStr = fileStats ? window.serverIO.formatSize(fileStats.size) : '';
            // AI 模式下，displayName 就是 Prompt
            const displayName = baseName;

            return {
                id: index,
                name: file.name,
                displayName: displayName,
                fullPath: file.path,
                categoryName: parentDirName, 
                cat: meta.cat || 'other',
                color: meta.color, 
                thumb: jpgPath, 
                icon: isAiCategory ? '🎨' : '📄', // 区分图标
                size: sizeStr,
                mtime: fileStats ? fileStats.mtime : 0,
                isAi: isAiCategory // 标记是否为 AI 提示词
            };
        }));

        // 过滤掉不符合条件的资源
        realAssets = potentialAssets.filter(item => item !== null);

        // 默认排序：按修改时间倒序 (最新的在前)
        realAssets.sort((a, b) => new Date(b.mtime) - new Date(a.mtime));

        console.log(`Loaded ${realAssets.length} assets`);
        // 渲染时保留当前的搜索关键词
        render(searchInput.value); 

    } catch (err) {
        console.error("Failed to load assets:", err);
        // 如果是文件未找到错误，也视为暂无数据
        if (err.code === 'ENOENT' || err.message.includes('ENOENT')) {
             grid.innerHTML = '<div style="color:#666; text-align:center; padding:40px;">暂无数据</div>';
             itemCount.innerText = '0 个项目';
        } else {
            grid.innerHTML = `<div style="color:#e74c3c; text-align:center; padding:20px;">加载失败: ${err.message}</div>`;
            itemCount.innerText = '错误';
        }
    }
}


// 辅助：RGB转Hex
function componentToHex(c) {
    const hex = c.toString(16);
    return hex.length == 1 ? "0" + hex : hex;
}

function rgbToHex(r, g, b) {
    return "#" + componentToHex(r) + componentToHex(g) + componentToHex(b);
}

// 辅助：Hex转RGB
function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
    } : null;
}

// 辅助：计算颜色距离 (欧氏距离)
function getColorDistance(color1, color2) {
    if (!color1 || !color2) return 1000;

    // 统一转为 RGB 对象
    const toRgb = (c) => {
        if (typeof c !== 'string') return null;
        c = c.trim().toLowerCase();
        
        // Hex
        if (c.startsWith('#')) {
            return hexToRgb(c);
        }
        
        // RGB string: "rgb(255, 0, 0)"
        if (c.startsWith('rgb')) {
            const parts = c.match(/\d+/g);
            if (parts && parts.length >= 3) {
                return { r: parseInt(parts[0]), g: parseInt(parts[1]), b: parseInt(parts[2]) };
            }
        }
        return null;
    };

    const rgb1 = toRgb(color1);
    const rgb2 = toRgb(color2);
    
    if (!rgb1 || !rgb2) {
        // console.warn(`[getColorDistance] Invalid color format: ${color1} vs ${color2}`);
        return 1000; 
    }

    return Math.sqrt(
        Math.pow(rgb1.r - rgb2.r, 2) +
        Math.pow(rgb1.g - rgb2.g, 2) +
        Math.pow(rgb1.b - rgb2.b, 2)
    );
}


// 辅助：提取图片主色调 (优化版：带 Base64 支持)
function extractImageColor(imagePath) {
    // 确保依赖函数存在 (防止作用域问题)
    const componentToHex = (c) => {
        const hex = c.toString(16);
        return hex.length == 1 ? "0" + hex : hex;
    };
    const rgbToHex = (r, g, b) => {
        return "#" + componentToHex(r) + componentToHex(g) + componentToHex(b);
    };

    const log = (msg) => {
        // 尝试写入全局日志缓存
        if(window.logToBuffer) window.logToBuffer(msg);
        console.log(msg);
    };

    return new Promise((resolve) => {
        log(`[extractImageColor] Start: ${imagePath}`);
        
        // 0. 检查 Node.js 环境
        if (!window.serverIO || !window.serverIO.isNodeEnabled) {
            log("[extractImageColor] Warning: Node.js/serverIO not available.");
        }

        const img = new Image();
        
        img.onload = () => {
            try {
                // log(`[extractImageColor] Image loaded. Size: ${img.width}x${img.height}`);
                // 1. 缩放到 100x100 进行全图采样
                const size = 100;
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                canvas.width = size;
                canvas.height = size;
                ctx.drawImage(img, 0, 0, size, size);
                
                const data = ctx.getImageData(0, 0, size, size).data;
                
                // 快速检查是否有像素
                let hasPixels = false;
                for(let i=0; i<data.length; i+=4) {
                    if(data[i+3] > 0) {
                        hasPixels = true;
                        break;
                    }
                }
                
                if (!hasPixels) {
                    log("[extractImageColor] Image is fully transparent.");
                    resolve("#cccccc");
                    return;
                }

                const colorCounts = {};
                let maxCount = 0;
                let maxColor = null;
                
                const grayCounts = {}; 
                let maxGrayCount = 0;
                let maxGrayColor = null;

                const step = 20; 
                
                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    const a = data[i + 3];

                    if (a < 128) continue;

                    const max = Math.max(r, g, b);
                    const min = Math.min(r, g, b);
                    const diff = max - min; 
                    const luma = 0.299 * r + 0.587 * g + 0.114 * b; 

                    const isGray = diff < 20; 
                    const isBlack = luma < 40; 
                    const isWhite = luma > 215;

                    const qr = Math.round(r / step) * step;
                    const qg = Math.round(g / step) * step;
                    const qb = Math.round(b / step) * step;
                    const key = `${qr},${qg},${qb}`;

                    if (isGray || isBlack || isWhite) {
                        grayCounts[key] = (grayCounts[key] || 0) + 1;
                        if (grayCounts[key] > maxGrayCount) {
                            maxGrayCount = grayCounts[key];
                            maxGrayColor = { r: qr, g: qg, b: qb };
                        }
                    } else {
                        colorCounts[key] = (colorCounts[key] || 0) + 1;
                        if (colorCounts[key] > maxCount) {
                            maxCount = colorCounts[key];
                            maxColor = { r: qr, g: qg, b: qb };
                        }
                    }
                }
                
                let finalColor = maxColor || maxGrayColor || { r: 204, g: 204, b: 204 };
                
                const clamp = (v) => Math.max(0, Math.min(255, v));
                const hex = rgbToHex(clamp(finalColor.r), clamp(finalColor.g), clamp(finalColor.b));
                log(`[extractImageColor] Result: ${hex}`);
                resolve(hex);

            } catch (e) {
                log(`[extractImageColor] Error: ${e.message}`);
                resolve("#cccccc");
            }
        };
        
        img.onerror = (e) => {
            log(`[extractImageColor] Failed to load image: ${imagePath}`);
            resolve("#cccccc");
        };

        // 优先尝试使用 Node.js 读取并转为 Base64
        let src = '';
        if (window.serverIO && window.serverIO.isNodeEnabled && window.serverIO.readFileBase64) {
            try {
                // log("[extractImageColor] Trying Base64 mode...");
                const b64 = window.serverIO.readFileBase64(imagePath);
                if (b64) {
                    // log("[extractImageColor] Base64 read success.");
                    const ext = window.serverIO.pathUtils.extname(imagePath).toLowerCase();
                    let mime = 'image/jpeg';
                    if (ext === '.png') mime = 'image/png';
                    src = `data:${mime};base64,${b64}`;
                } else {
                    log("[extractImageColor] Base64 read returned null/empty. File may not exist or is empty.");
                }
            } catch (err) {
                log(`[extractImageColor] Base64 read failed: ${err.message}`);
            }
        } else {
             log("[extractImageColor] Node/readFileBase64 unavailable, skipping Base64.");
        }

        // 回退到 URL 方式
        if (!src) {
            log("[extractImageColor] Fallback to URL mode.");
            src = imagePath.replace(/\\/g, '/');
            if (src.startsWith('//')) {
                src = 'file:' + src;
            } else {
                if (!src.startsWith('/')) src = '/' + src;
                src = 'file://' + src;
            }
            src = src.replace(/#/g, '%23').replace(/\?/g, '%3F');
            log(`[extractImageColor] URL: ${src}`);
        }
        
        img.src = src;
    });
}

// 辅助：执行删除操作 (内部调用)
async function executeDelete(item) {
    // 显示删除中状态（可选：可以在界面上给个 loading）
    const { pathUtils, deleteFile } = window.serverIO;
    
    const psdPath = item.fullPath;
    const jpgPath = item.thumb;
    // json 路径推导
    const ext = pathUtils.extname(item.name);
    const baseName = pathUtils.basename(item.name, ext);
    // 确保目录正确
    const currentDir = pathUtils.dirname(psdPath);
    const jsonPath = pathUtils.join(currentDir, baseName + '.json');

    console.log("Deleting asset:", item.name);
    
    // 并行删除三个文件
    const results = await Promise.all([
        deleteFile(psdPath),
        deleteFile(jpgPath),
        deleteFile(jsonPath)
    ]);

    // 只要主文件 (PSD) 删除成功，就视为成功
    if (results[0]) {
        // 日志
        logSystemAction('DELETE', `Deleted asset`);

        showMessage("成功", "文件已删除");
        // 从列表中移除并刷新
        realAssets = realAssets.filter(a => a.id !== item.id);
        render(searchInput.value);
    } else {
        showMessage("错误", "删除失败，请检查文件权限", true);
    }
}

// 删除确认模态框相关
const deleteModal = document.getElementById('deleteModal');
const btnDeleteConfirm = document.getElementById('btnDeleteConfirm');
const btnDeleteCancel = document.getElementById('btnDeleteCancel');
const deleteMsgContent = document.getElementById('deleteMsgContent');
let itemPendingDelete = null;

// 初始化删除模态框事件
if (deleteModal) {
    btnDeleteCancel.addEventListener('click', () => {
        deleteModal.style.display = 'none';
        itemPendingDelete = null;
    });

    btnDeleteConfirm.addEventListener('click', async () => {
        if (itemPendingDelete) {
            const item = itemPendingDelete;
            
            // 按钮变为处理中
            const originalText = btnDeleteConfirm.innerText;
            btnDeleteConfirm.innerText = "删除中...";
            btnDeleteConfirm.disabled = true;

            await executeDelete(item);
            
            // 恢复并关闭
            btnDeleteConfirm.innerText = originalText;
            btnDeleteConfirm.disabled = false;
            deleteModal.style.display = 'none';
            itemPendingDelete = null;
        }
    });

    // 点击遮罩层关闭
    deleteModal.addEventListener('click', (e) => {
        if (e.target === deleteModal) {
            deleteModal.style.display = 'none';
            itemPendingDelete = null;
        }
    });
}

// 辅助：删除资源 (触发入口)
function deleteAsset(item) {
    if (!window.serverIO || !window.serverIO.isNodeEnabled) return;

    itemPendingDelete = item;
    if (deleteMsgContent) {
        deleteMsgContent.innerText = `确定要删除 "${item.name}" 吗？`;
    }
    if (deleteModal) {
        deleteModal.style.display = 'flex';
    }
}

// 0. 网络状态检测 (非阻塞)
function checkNetwork() {
    connectionStatus.innerHTML = '<span style="color:orange">●</span> Connecting...';
    
    // 如果 Node.js 未启用，直接标记为 Offline
    if (!window.serverIO || !window.serverIO.isNodeEnabled) {
        connectionStatus.innerHTML = '<span style="color:#e74c3c">●</span> Offline (No Node)';
        serverInfo.innerText = `Node.js unavailable`;
        return;
    }

    // 设置超时机制，防止 checkAccess 挂起太久
    const timeoutPromise = new Promise(resolve => setTimeout(() => resolve('TIMEOUT'), 5000));
    
    // 使用 io.js 中的 checkAccess 函数
    Promise.race([
        window.serverIO.checkAccess(NAS_PATH),
        timeoutPromise
    ]).then(result => {
        if (result === 'TIMEOUT') {
             console.warn("Network check timed out");
             connectionStatus.innerHTML = '<span style="color:orange">●</span> Timeout';
             serverInfo.innerText = `Timeout: ${NAS_PATH}`;
        } else if (result === true) { // isOnline
            connectionStatus.innerHTML = '<span style="color:#2ecc71">●</span> Online'; // 绿色
            serverInfo.innerText = `检测到网络正常`; // 临时状态
            // 连通后，初始化导航并加载数据
            initNavigation();
        } else {
            // result 是错误字符串
            connectionStatus.innerHTML = '<span style="color:#e74c3c">●</span> Error'; // 红色
            serverInfo.innerText = `错误: ${result}`;
            serverInfo.title = `路径: ${NAS_PATH}\n错误: ${result}`;
        }
    }).catch(err => {
        console.error("Network check failed:", err);
        connectionStatus.innerHTML = '<span style="color:gray">●</span> SysErr';
        serverInfo.innerText = `SysErr: ${err.message}`;
    });
}

// 1. 渲染列表
let currentFilterColor = null; // 当前选中的颜色

// === 分页与滚动加载状态 ===
const scrollWrapper = document.querySelector('.waterfall-scroll-wrapper');
let currentPage = 1;
const PAGE_SIZE = 20;
let currentRenderData = []; // 当前筛选后的全量数据
let currentColumns = [];    // 当前的列 DOM 引用
let isRenderLoading = false; // 加载锁

// 监听滚动加载
if (scrollWrapper) {
    scrollWrapper.addEventListener('scroll', () => {
        // 距离底部 200px 时预加载下一页
        if (scrollWrapper.scrollTop + scrollWrapper.clientHeight >= scrollWrapper.scrollHeight - 200) {
            loadMore();
        }
    });
}

/**
 * 加载更多卡片 (分页逻辑)
 */
function loadMore() {
    if (isRenderLoading) return;
    
    const start = (currentPage - 1) * PAGE_SIZE;
    if (start >= currentRenderData.length) return;
    
    isRenderLoading = true;
    
    // 截取当前页的数据
    const end = Math.min(start + PAGE_SIZE, currentRenderData.length);
    const batch = currentRenderData.slice(start, end);
    
    // 批量生成卡片
    batch.forEach((item, batchIndex) => {
        // 还原全局索引，用于 Round Robin 分配
        const globalIndex = start + batchIndex;
        
        const card = document.createElement('div');
        card.className = item.isAi ? 'card ai-card' : 'card';
        
        // 如果有真实缩略图，计算显示
        let imgHtml = `<div class="card-icon">${item.icon}</div>`;
        if (item.thumb) {
            // 获取缓存路径（如果存在），否则返回原路径并触发后台缓存
            const finalPath = ThumbnailCache ? ThumbnailCache.get(item.thumb) : item.thumb;
            
            // 将反斜杠转换为正斜杠以兼容浏览器 URL
            const cleanPath = finalPath.replace(/\\/g, '/');
            // 使用 CSS 类控制样式，不再写死 style
            imgHtml = `<img src="file:///${cleanPath}" onerror="this.style.display='none'">`;
        }
        
        // 颜色标记 (可选，用于调试或展示)
        let colorBadge = '';
        /* 
        // 隐藏颜色小圆点，用户反馈不需要显示
        if (item.color) {
            colorBadge = `<div style="width:12px;height:12px;border-radius:50%;background:${item.color};border:1px solid rgba(255,255,255,0.3);margin-left:auto;"></div>`;
        }
        */

        // 根据类型生成不同的按钮
        let overlayBtns = '';
        if (item.isAi) {
            // AI 提示词模式
            overlayBtns = `
                <div class="overlay-btn btn-copy">复制</div>
                <div class="overlay-btn btn-edit">编辑</div>
                <div class="overlay-btn btn-delete" style="background: rgba(231, 76, 60, 0.2); border-color: rgba(231, 76, 60, 0.3);">删除</div>
            `;
        } else {
            // 普通素材模式
            overlayBtns = `
                <div class="overlay-btn btn-open" data-path="${item.fullPath || item.path}">打开副本</div>
                <div class="overlay-btn btn-delete" style="background: rgba(231, 76, 60, 0.2); border-color: rgba(231, 76, 60, 0.3);">删除</div>
            `;
        }

        card.innerHTML = `
            <div class="card-img-wrapper">
                ${imgHtml}
                <div class="card-overlay">
                    ${overlayBtns}
                </div>
            </div>
            <div class="card-info">
                    <div class="card-title" title="${item.name}">${item.displayName || item.name}</div>
                    <div class="card-meta">
                        <span>${item.categoryName || ''}</span>
                        ${colorBadge}
                        <span class="size-tag">${item.size || ''}</span>
                    </div>
                </div>
        `;
        
        // 绑定事件
        // 只有当有 fullPath (真实数据) 或 path (Mock数据) 时才绑定
        const targetPath = item.fullPath || item.path;
        if (targetPath) {
            
            if (item.isAi) {
                // AI 提示词事件绑定
                const btnCopy = card.querySelector('.btn-copy');
                const btnEdit = card.querySelector('.btn-edit');
                
                if (btnCopy) {
                    btnCopy.addEventListener('click', (e) => {
                        e.stopPropagation();
                        copyToClipboard(item.displayName);
                        // 日志
                        logSystemAction('COPY', `Copied prompt`);
                        
                        // 简单的视觉反馈
                        const originalText = btnCopy.innerText;
                        btnCopy.innerText = "已复制!";
                        setTimeout(() => btnCopy.innerText = originalText, 1000);
                    });
                }
                
                if (btnEdit) {
                    btnEdit.addEventListener('click', (e) => {
                        e.stopPropagation();
                        // 调用重命名/编辑弹窗
                        if (typeof openRenameModal === 'function') {
                            openRenameModal(item);
                        } else {
                            console.error("openRenameModal is not defined");
                        }
                    });
                }
                
            } else {
                // 普通素材事件绑定
                // 转义反斜杠，防止 JS 字符串解析错误
                // const safePath = targetPath.replace(/\\/g, '\\\\');
                // 直接绑定，不通过 HTML 属性传递复杂字符串，避免转义地狱
                card.querySelector('.btn-open').addEventListener('click', () => openAsset(targetPath));
            }
            
            

            // 绑定删除按钮
            const btnDelete = card.querySelector('.btn-delete');
            if (btnDelete) {
                // 删除按钮添加 hover 红色效果
                btnDelete.addEventListener('mouseenter', () => {
                    btnDelete.style.background = '#e74c3c';
                    btnDelete.style.borderColor = '#e74c3c';
                });
                btnDelete.addEventListener('mouseleave', () => {
                    btnDelete.style.background = 'rgba(231, 76, 60, 0.2)';
                    btnDelete.style.borderColor = 'rgba(231, 76, 60, 0.3)';
                });
                
                btnDelete.addEventListener('click', (e) => {
                    e.stopPropagation(); // 防止触发卡片点击
                    deleteAsset(item);
                });
            }
        }

        // 将卡片分配到对应的列 (Round Robin 策略：按顺序分配)
        if (currentColumns.length > 0) {
            currentColumns[globalIndex % currentColumns.length].appendChild(card);
        }
    });

    currentPage++;
    
    // 更新底部状态
    if (itemCount) {
        if (end >= currentRenderData.length) {
             itemCount.innerText = `共 ${currentRenderData.length} 个项目`;
        } else {
             itemCount.innerText = `已加载 ${end} / ${currentRenderData.length} 个项目`;
        }
    }
    
    isRenderLoading = false;
}

function render(filterText = '', category = 'all') {
    console.log(`[Render] Called. FilterText: "${filterText}", Color: ${currentFilterColor}`);
    
    // 优先使用真实数据，如果没有则回退到 mock（或者这里直接改用 realAssets）
    const sourceData = realAssets.length > 0 ? realAssets : mockAssets;
    
    // 如果有颜色筛选，先计算距离并排序
    let dataToRender = [...sourceData];
    
    if (currentFilterColor) {
        // 计算每个素材与目标颜色的距离
        dataToRender.forEach(item => {
            if (item.color) {
                item._distance = getColorDistance(currentFilterColor, item.color);
                console.log(`[ColorDebug] ${item.name} | Target: ${currentFilterColor} | Item: ${item.color} | Dist: ${item._distance}`);
            } else {
                item._distance = 9999; // 没有颜色的排最后
            }
        });
        
        // 排序：距离越小越靠前
        dataToRender.sort((a, b) => a._distance - b._distance);
        
        // 过滤：只显示距离小于一定阈值的？或者全部显示但排序？
        // 建议：距离过大的直接过滤掉，避免不相关的干扰
        // 阈值设为 250 (放宽匹配范围，RGB 空间最大距离约 441)
        // 用户反馈可能范围太小，稍微放宽到 300 -> 用户反馈关联性不强，收紧到 150
        const threshold = 150;
        const countBefore = dataToRender.length;
        dataToRender = dataToRender.filter(item => item._distance < threshold);
        console.log(`[ColorFilter] Threshold: ${threshold}. Items: ${countBefore} -> ${dataToRender.length}`);
    }

    const filtered = dataToRender.filter(item => {
        if (category !== 'all' && item.cat !== category) return false;
        // 如果已通过颜色筛选，filterText 为空时不再过滤；若 filterText 有值则叠加过滤
        if (filterText && !item.name.toLowerCase().includes(filterText.toLowerCase())) return false;
        return true;
    });

    // 2. 重置视图
    grid.innerHTML = '';
    if (scrollWrapper) scrollWrapper.scrollTop = 0;

    if (filtered.length === 0) {
        grid.innerHTML = '<div style="color:#666; text-align:center; padding:20px;">暂无数据</div>';
        itemCount.innerText = '0 个项目';
        currentRenderData = [];
        return;
    }

    // 3. 初始化分页状态
    currentRenderData = filtered;
    currentPage = 1;
    isRenderLoading = false;

    // 4. 瀑布流布局初始化：动态计算列数
    // 动态计算列数 (最小卡片宽度 ~160px)
    const containerWidth = grid.clientWidth > 0 ? grid.clientWidth : (window.innerWidth - 240); // 减去侧边栏估算
    const minCardWidth = 160; 
    const colCount = Math.max(2, Math.floor(containerWidth / minCardWidth));
    
    currentColumns = [];
    for (let i = 0; i < colCount; i++) {
        const col = document.createElement('div');
        col.className = 'waterfall-column';
        grid.appendChild(col);
        currentColumns.push(col);
    }

    // 5. 加载第一批数据
    loadMore();
}

// 监听窗口调整，重新计算列数
let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        // 只有当 grid 有内容时才重绘
        if (realAssets.length > 0 || mockAssets.length > 0) {
            render(searchInput.value);
        }
    }, 200);
});


// 2. 交互逻辑：打开副本
function openAsset(fullPath) {
    console.log(`尝试打开: ${fullPath}`);
    if (!fullPath) {
        showMessage("错误", "文件路径无效", true);
        return;
    }
    
    // 使用新的路径处理逻辑，转换为正斜杠形式
    const safePath = normalizePathForJsx(fullPath);
    console.log(`JSX Safe Path: ${safePath}`);

    const script = `openAsCopy('${safePath}')`;
    
    csInterface.evalScript(script, (result) => {
        console.log(`Open Result for ${safePath}:`, result);
        if (result === 'SUCCESS') {
            // 日志
            logSystemAction('OPEN', `Opened asset`);
            // showMessage("成功", "文件已作为副本打开"); // 打开成功通常不需要弹窗干扰
        } else {
            showMessage("打开失败", `路径: ${safePath}\n错误: ${result}`, true);
            console.error('JSX Error:', result);
        }
    });
}

// 4. 导入功能
const modal = document.getElementById('importModal');
const inputName = document.getElementById('importName');
const inputL1 = document.getElementById('importL1');
const inputL2 = document.getElementById('importL2');
const inputL3 = document.getElementById('importL3');
const groupImportL3 = document.getElementById('groupImportL3'); // 用于控制显隐
const importPrompt = document.getElementById('importPrompt'); // 新增：Prompt 编辑框

const btnCloseImportIcon = document.getElementById('btnCloseImportIcon');
const btnConfirmImport = document.getElementById('btnConfirmImport');

// 辅助：切换 Prompt 输入框显示
function toggleImportPromptField() {
    const isAi = inputL1.value === 'AI 提示词';
    if (isAi) {
        importPrompt.style.display = 'block';
        inputName.style.display = 'none'; // 隐藏普通文件名输入框
        // 如果有值，同步到 prompt 框
        if (inputName.value && !importPrompt.value) {
            importPrompt.value = inputName.value;
        }
    } else {
        importPrompt.style.display = 'none';
        inputName.style.display = 'block';
    }
}

// 监听 Prompt 输入，实时清洗并同步到隐藏的 inputName (用于最终提交)
if (importPrompt) {
    importPrompt.addEventListener('input', () => {
        let val = importPrompt.value;
        // 替换换行符为空格
        val = val.replace(/[\r\n]+/g, ' ');
        // 简单的字符过滤，保留大部分内容，在提交时再做严格清洗
        inputName.value = val;
    });
}

// 填充导入弹窗的一级分类
function populateImportL1() {
    inputL1.innerHTML = '';
    Object.keys(CATEGORY_HIERARCHY).forEach(key => {
        const option = document.createElement('option');
        option.value = key;
        option.innerText = key;
        inputL1.appendChild(option);
    });
    // 默认选第一个
    toggleImportPromptField(); // 初始化状态
}

// 填充导入弹窗的二级分类
function populateImportL2(l1Key) {
    inputL2.innerHTML = '';
    
    // 安全检查
    if (!l1Key || !CATEGORY_HIERARCHY[l1Key]) return;

    const l2Items = CATEGORY_HIERARCHY[l1Key];
    // if (!l2Items) return; // 上面已检查
    
    Object.keys(l2Items).forEach(key => {
        const option = document.createElement('option');
        option.value = key;
        option.innerText = key;
        inputL2.appendChild(option);
    });
    
    // 触发 L3 更新
    // 默认选中第一个 L2
    if (inputL2.options.length > 0) {
        inputL2.selectedIndex = 0;
        populateImportL3(l1Key, inputL2.value);
    } else {
        // 如果没有二级分类，隐藏三级
        groupImportL3.style.display = 'none';
    }
}

// 填充导入弹窗的三级分类
function populateImportL3(l1Key, l2Key) {
    inputL3.innerHTML = '';
    
    // 安全检查：如果没有二级分类或者二级分类下没有三级数据
    if (!l1Key || !l2Key || 
        !CATEGORY_HIERARCHY[l1Key] || 
        !CATEGORY_HIERARCHY[l1Key][l2Key] || 
        CATEGORY_HIERARCHY[l1Key][l2Key].length === 0) {
        
        groupImportL3.style.display = 'none';
        return;
    }
    
    const l3Items = CATEGORY_HIERARCHY[l1Key][l2Key];
    groupImportL3.style.display = 'block'; // 显示
    
    l3Items.forEach(item => {
        const option = document.createElement('option');
        option.value = item;
        option.innerText = item;
        inputL3.appendChild(option);
    });
}

// 监听分类联动
inputL1.addEventListener('change', () => {
    populateImportL2(inputL1.value);
    toggleImportPromptField(); // 切换输入框显示
});
inputL2.addEventListener('change', () => {
    populateImportL3(inputL1.value, inputL2.value);
});


document.getElementById('btnImport').addEventListener('click', () => {
    // 智能导入逻辑
    // 1. 获取当前文档名称
    csInterface.evalScript("getActiveDocName()", (docName) => {
        if (docName && docName !== "undefined") {
            // 自动填充名称（去除扩展名）
            const nameWithoutExt = docName.replace(/\.[^\.]+$/, '');
            inputName.value = nameWithoutExt;

            // 智能分类识别
            // 默认选中当前导航的状态
            populateImportL1();
            
            let matched = false;
            
            // 尝试从文件名推断分类
            // 遍历所有可能的分类组合
            for (const l1Key in CATEGORY_HIERARCHY) {
                if (matched) break;
                
                const l2Obj = CATEGORY_HIERARCHY[l1Key];
                for (const l2Key in l2Obj) {
                    if (l2Key === "全部") continue; // 跳过"全部"
                    
                    // 检查 L2 名称是否在文件名中
                    if (nameWithoutExt.includes(l2Key)) {
                        inputL1.value = l1Key;
                        populateImportL2(l1Key);
                        
                        inputL2.value = l2Key;
                        populateImportL3(l1Key, l2Key);
                        
                        // 进一步检查 L3
                        const l3List = l2Obj[l2Key];
                        if (Array.isArray(l3List)) {
                             for (const l3Item of l3List) {
                                 if (nameWithoutExt.includes(l3Item)) {
                                     inputL3.value = l3Item;
                                     break; // 找到第一个匹配的 L3 即可
                                 }
                             }
                        }
                        
                        matched = true;
                        console.log(`Auto-matched category: ${l1Key} / ${l2Key}`);
                        break;
                    }
                }
            }

            // 如果没有匹配到，则尝试恢复当前选中的分类 (如果存在)
            if (!matched && currentL1 && Object.keys(CATEGORY_HIERARCHY).includes(currentL1)) {
                inputL1.value = currentL1;
                populateImportL2(currentL1);
                
                if (currentL2 && CATEGORY_HIERARCHY[currentL1][currentL2]) {
                    inputL2.value = currentL2;
                    populateImportL3(currentL1, currentL2);
                    
                    if (currentL3) {
                         // 检查当前 L3 是否在列表里
                         const options = Array.from(inputL3.options).map(o => o.value);
                         if (options.includes(currentL3)) {
                             inputL3.value = currentL3;
                         }
                    }
                }
            }
            
            // 确保 Prompt 框状态正确
            toggleImportPromptField();
            
            // 如果是 AI 提示词，预填充 Prompt 框
            if (inputL1.value === 'AI 提示词' && inputName.value) {
                importPrompt.value = inputName.value;
            } else {
                importPrompt.value = '';
            }

        } else {
            inputName.value = "New_Asset";
            populateImportL1(); // 默认初始化
            toggleImportPromptField();
        }
        
        // 显示弹窗
        modal.style.display = 'flex';
    });
});

btnCloseImportIcon.addEventListener('click', () => {
    modal.style.display = 'none';
});

// 点击遮罩层关闭
modal.addEventListener('click', (e) => {
    if (e.target === modal) {
        modal.style.display = 'none';
    }
});

btnConfirmImport.addEventListener('click', () => {
    let fileName = inputName.value.trim();
    
    // 如果是 AI 提示词，且 Prompt 框有值，优先使用 Prompt 框的内容（并进行清洗）
    const isAi = inputL1.value === 'AI 提示词';
    if (isAi) {
        // 使用 Prompt 框的内容，如果为空则退回到 inputName (inputName 可能在后台被修改)
        let promptVal = importPrompt.value.trim();
        if (promptVal) {
             // 再次进行换行处理，防止用户直接粘贴
             promptVal = promptVal.replace(/[\r\n]+/g, ' ');
             fileName = promptVal;
        }
    }

    if (!fileName) {
        showMessage("提示", "请输入文件名称/Prompt", true);
        return;
    }
    
    const l1 = inputL1.value;
    const l2 = inputL2.value;
    const l3 = groupImportL3.style.display !== 'none' ? inputL3.value : null; // 只有显示的 L3 才是有效的
    
    // 显示处理中状态
    const originalText = btnConfirmImport.innerText;
    btnConfirmImport.innerText = "处理中...";
    btnConfirmImport.disabled = true;
    
    // 构造保存路径
    // 路径规则: NAS_PATH / library / L1 / L2 / [L3] / [Date]
    
    const { pathUtils } = window.serverIO;
    // NAS_PATH 已经包含了 library
    
    // 特殊映射: AI 提示词 -> Prompt
    let realL1 = l1;
    if (l1 === 'AI 提示词') {
        realL1 = 'Prompt';
    }

    let targetDir = pathUtils.join(NAS_PATH, realL1);
    
    if (l2 && l2 !== '全部') {
        targetDir = pathUtils.join(targetDir, l2);
    }
    
    if (l3) {
        targetDir = pathUtils.join(targetDir, l3);
    }
    
    // 加上日期子文件夹? 
    // 假设：如果有 L3，就不需要日期了？或者统一都加？
    // 为了保持一致性，还是加上日期文件夹比较稳妥，防止重名和单文件夹爆炸。
    const date = new Date();
    const dateFolder = `${date.getFullYear()}${(date.getMonth() + 1).toString().padStart(2, '0')}`;
    targetDir = pathUtils.join(targetDir, dateFolder);
    
    console.log("Import Target:", targetDir);
    
    // 确保目录存在
    const dirCreated = window.serverIO.createDir(targetDir);
    if (!dirCreated) {
        showMessage("错误", "无法创建目标文件夹: " + targetDir, true);
        btnConfirmImport.innerText = originalText;
        btnConfirmImport.disabled = false;
        return;
    }
    
    // 智能替换非法字符 (与重命名逻辑保持一致)
    // : -> -
    // < > -> { }
    // " -> '
    // | -> ,
    // \ / * ? -> _
    const safeName = fileName
        .replace(/:/g, '-')
        .replace(/</g, '{')
        .replace(/>/g, '}')
        .replace(/"/g, "'")
        .replace(/\|/g, ',')
        .replace(/[\\/*?]/g, '_');
    
    // 如果是 AI 提示词，我们允许文件名稍微长一点（因为是 Prompt），但也有限制
    // Windows 路径长度限制通常是 260 字符，减去目录长度，剩下的给文件名
    // 这里简单做个截断提醒
    if (safeName.length > 200) {
        showMessage("提示", "Prompt 过长，文件名将被截断，可能会影响完整性。", true);
        // 不强制 return，系统底层可能会处理或报错，让它尝试写入
    }

    const psdPath = pathUtils.join(targetDir, safeName + ".psd");
    const jpgPath = pathUtils.join(targetDir, safeName + ".jpg");
    const jsonPath = pathUtils.join(targetDir, safeName + ".json");
    
    // 1. 调用 JSX 保存 PSD 和 JPG
    // 需要转义路径
    const normalizedPsdPath = normalizePathForJsx(psdPath);
    const normalizedJpgPath = normalizePathForJsx(jpgPath);
    // JSX 里的字符串传递不需要像 JSON 那样双重转义，但为了安全起见
    // 其实 normalizePathForJsx 已经把斜杠变成了正斜杠 /，在 JSX 里是安全的。
    // 之前的代码用了 escapedPsdPath.replace(/\\/g, "\\\\") 是针对反斜杠的。
    // 现在我们可以直接传正斜杠路径。
    
    csInterface.evalScript(`importToNas("${normalizedPsdPath}", "${normalizedJpgPath}")`, async (result) => {
        if (result === "SUCCESS") {
            
            // 提取颜色
            const extractedColor = await extractImageColor(jpgPath);
            
            // 2. JS 生成并写入 JSON
            const metaData = {
                id: Date.now(),
                name: safeName + ".psd",
                l1: l1,
                l2: l2,
                l3: l3,
                cat: l3 || l2 || 'other', // 优先使用 L3 或 L2 作为分类，不再写死 'psd'
                color: extractedColor, 
                icon: "📄",
                size: "0MB", // 暂不计算
                path: psdPath // 记录完整路径
            };
            
            const jsonSuccess = window.serverIO.writeJson(jsonPath, metaData);
            
            if (jsonSuccess) {
                // 日志
                logSystemAction('IMPORT', `Imported to ${l1}/${l2}${l3 ? '/'+l3 : ''}`);

                showMessage("成功", "导入成功！", false, 1000); // 1秒后自动关闭
                modal.style.display = 'none';
                // 刷新列表 (重新加载当前视图)
                loadAssetsForCurrentSelection();
            } else {
                showMessage("警告", "PSD 保存成功，但 JSON 元数据写入失败。", true);
            }
        } else if (result === "NO_DOC") {
            showMessage("提示", "请先在 Photoshop 中打开一个文档。", true);
        } else {
            showMessage("错误", "导入失败: " + result, true);
        }
        
        // 恢复按钮状态
        btnConfirmImport.innerText = originalText;
        btnConfirmImport.disabled = false;
    });
});

// === 事件监听 ===

// 搜索框
searchInput.addEventListener('input', (e) => {
    const val = e.target.value.trim();

    // 特殊命令检查：/admin
    if (val === '/admin') {
        openAdminPanel();
        e.target.value = ''; // 清空
        render(''); // 确保显示全部
        return;
    }
    
    // 特殊命令检查：/clean
    if (val === '/clean') {
        openCleanPanel();
        e.target.value = '';
        render('');
        return;
    }

    // 仅在当前已加载的数据中进行过滤
    render(e.target.value); 
});

// 隐藏命令：在搜索框输入特定指令并回车执行
searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const val = searchInput.value.trim();
        // 指令：/update 或 /fix
                if (val.startsWith('/update') || val.startsWith('/fix')) {
                    e.preventDefault();
                    const isForce = val.includes('force'); // 检测是否包含 force 参数
                    searchInput.value = ''; // 清空
                    render(''); // 重置筛选
                    
                    if (window.batchUpdateColors && window.NAS_PATH) {
                        window.batchUpdateColors(window.NAS_PATH, isForce);
                    } else {
                        showMessage("错误", "功能未就绪或路径无效", true);
                    }
                }
    }
});

// 颜色筛选器相关
const btnColorFilter = document.getElementById('btnColorFilter');
const colorFilterInput = document.getElementById('colorFilterInput');
const btnClearColor = document.getElementById('btnClearColor');
const colorIcon = document.getElementById('colorIcon');

if (btnColorFilter && colorFilterInput) {
    // 点击按钮触发颜色选择
    btnColorFilter.addEventListener('click', () => {
        colorFilterInput.click();
    });

    // 监听颜色变化 (input: 拖动时实时触发, change: 关闭选色器时触发)
    const handleColorChange = (e) => {
        currentFilterColor = e.target.value;
        console.log(`[ColorInput] Value changed to: ${currentFilterColor}`);
        
        // 更新 UI
        colorIcon.style.display = 'none'; // 隐藏图标
        btnColorFilter.style.backgroundColor = currentFilterColor;
        
        // 显示清除按钮
        if (btnClearColor) btnClearColor.style.display = 'flex';
        
        // 触发渲染
        render(searchInput.value);
    };

    colorFilterInput.addEventListener('input', handleColorChange);
    colorFilterInput.addEventListener('change', handleColorChange);
}

// 清除颜色筛选
if (btnClearColor) {
    btnClearColor.addEventListener('click', (e) => {
        e.stopPropagation(); // 防止触发父级点击
        currentFilterColor = null;
        
        // 重置 UI
        colorIcon.style.display = 'block'; // 恢复图标
        btnColorFilter.style.backgroundColor = ''; // 恢复默认
        btnClearColor.style.display = 'none';
        
        // 触发渲染
        render(searchInput.value);
    });
}

// Tab 切换 (已废弃)
// tabs.forEach(tab => { ... });

// === 剪贴板辅助 ===
function copyToClipboard(text) {
    // 创建一个临时的 textarea 元素
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed'; // 避免滚动到底部
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    
    try {
        document.execCommand('copy');
        console.log('Copied to clipboard:', text);
    } catch (err) {
        console.error('Failed to copy:', err);
        showMessage("错误", "复制失败", true);
    } finally {
        document.body.removeChild(textarea);
    }
}

// === 重命名/编辑 Prompt 模态框逻辑 ===
const renameModal = document.getElementById('renameModal');
const renameInput = document.getElementById('renameInput'); // 新文件名输入框
const renamePromptContent = document.getElementById('renamePromptContent'); // Prompt 编辑框
const btnRenameConfirm = document.getElementById('btnRenameConfirm');
const btnRenameCancel = document.getElementById('btnRenameCancel');

// 正则工具栏元素
const toggleRegexTools = document.getElementById('toggleRegexTools');
const regexTools = document.getElementById('regexTools');
// const regexFind = document.getElementById('regexFind'); // 移除
const regexReplace = document.getElementById('regexReplace');
const btnRegexApply = document.getElementById('btnRegexApply');

let itemPendingRename = null;

function openRenameModal(item) {
    itemPendingRename = item;
    
    // 如果是 AI 提示词，displayName 就是 Prompt，且允许编辑 Prompt 内容
    // 此时文件名输入框应该显示 Prompt
    
    if (item.isAi) {
        renameInput.value = item.displayName; // 文件名 (Prompt)
        renamePromptContent.value = item.displayName; // Prompt 内容
        
        renameInput.style.display = 'none'; // AI 模式下隐藏单行输入框，使用多行
        
        if (renamePromptContent.parentElement) {
            renamePromptContent.parentElement.style.display = 'block'; // 显示多行编辑
        }
        
    } else {
        renameInput.value = item.displayName;
        
        renameInput.style.display = 'block'; // 普通模式显示单行
        
        if (renamePromptContent.parentElement) {
            renamePromptContent.parentElement.style.display = 'none'; // 隐藏
        }
    }
    
    if (renameModal) {
        renameModal.style.display = 'flex';
        // 自动聚焦
        setTimeout(() => {
            if (item.isAi) {
                renamePromptContent.focus();
            } else {
                renameInput.focus();
            }
        }, 100);
    }
}

// 监听 Textarea 同步到 Input (处理非法字符)
if (renamePromptContent) {
    renamePromptContent.addEventListener('input', () => {
        // 实时同步，但要处理换行符等，文件名不能有换行
        let val = renamePromptContent.value;
        // 替换换行符为空格
        val = val.replace(/[\r\n]+/g, ' ');
        renameInput.value = val;
    });
}

// 正则工具栏交互
if (toggleRegexTools && regexTools) {
    toggleRegexTools.addEventListener('click', () => {
        if (regexTools.style.display === 'none') {
            regexTools.style.display = 'block';
            toggleRegexTools.querySelector('span:last-child').innerText = '▲';
        } else {
            regexTools.style.display = 'none';
            toggleRegexTools.querySelector('span:last-child').innerText = '▼';
        }
    });
}

// 应用正则替换 (简化版：只替换引号内容)
if (btnRegexApply) {
    btnRegexApply.addEventListener('click', () => {
        // const findStr = regexFind.value; // 不再需要
        const replaceStr = regexReplace.value || '';
        
        let originalContent = renamePromptContent.value;
        if (!originalContent) return;

        // 1. 替换中文引号 “ 和 ” 为英文 "
        let newContent = originalContent.replace(/[“”]/g, '"');
        
        // 2. 核心逻辑：替换所有 "..." 内部的内容
        // 使用正则 /"[^"]*"/g 匹配双引号及其内部内容
        // 判断是否包含逗号(中英文)，如果包含则进入"按顺序替换模式"，否则为"批量统一替换模式"
        
        // 检测中英文逗号
        const hasSeparator = /[,，]/.test(replaceStr);

        if (hasSeparator) {
            // 顺序替换模式：AAA,123 -> 第1个换成AAA，第2个换成123...
            // 支持中文逗号分割
            const replacements = replaceStr.split(/[,，]/).map(s => s.trim());
            let index = 0;
            
            newContent = newContent.replace(/"[^"]*"/g, (match) => {
                // 如果还有对应的替换值，则替换；否则保持原样
                if (index < replacements.length) {
                    const val = replacements[index++];
                    // 如果值为空字符串，可能用户想保留空的 ""? 这里假设非 undefined 就用
                    return `"${val}"`;
                }
                return match;
            });
        } else {
            // 批量统一替换模式 (旧逻辑)：所有引号内容都变成 replaceStr
            newContent = newContent.replace(/"[^"]*"/g, `"${replaceStr}"`);
        }
        
        renamePromptContent.value = newContent;
        
        // 触发 input 事件以同步到 hidden input (如果有必要)
        const event = new Event('input');
        renamePromptContent.dispatchEvent(event);
        
        // 视觉反馈
        const originalBtnText = btnRegexApply.innerText;
        btnRegexApply.innerText = '完成';
        setTimeout(() => btnRegexApply.innerText = originalBtnText, 1000);
    });
}


// 确认重命名
if (btnRenameConfirm) {
    btnRenameConfirm.addEventListener('click', async () => {
        if (!itemPendingRename) return;
        
        const newNameRaw = renameInput.value.trim();
        if (!newNameRaw) {
            showMessage("错误", "名称不能为空", true);
            return;
        }
        
        // 过滤非法字符
        // Windows 文件名禁止: \ / : * ? " < > |
        // 我们将其替换为 - 或其他安全字符
        // : -> -
        // < > -> { }
        // " -> '
        // | -> ,
        let safeName = newNameRaw
            .replace(/:/g, '-')
            .replace(/</g, '{')
            .replace(/>/g, '}')
            .replace(/"/g, "'")
            .replace(/\|/g, ',')
            .replace(/[\\/*?]/g, '_'); // 剩余的用下划线
            
        // 检查文件名长度 (Windows MAX_PATH 限制，文件名通常限制 255 字符)
        if (safeName.length > 240) {
            // 提示用户
            if (!confirm("文件名过长 (超过240字符)，可能会被系统截断。是否继续？")) {
                return;
            }
            safeName = safeName.substring(0, 240);
        }
        
        // 构造新路径
        const { pathUtils, renameFile } = window.serverIO;
        const oldPath = itemPendingRename.fullPath;
        const dir = pathUtils.dirname(oldPath);
        const ext = pathUtils.extname(oldPath); // .png / .jpg
        
        const newPath = pathUtils.join(dir, safeName + ext);
        
        if (newPath === oldPath) {
            renameModal.style.display = 'none';
            return;
        }
        
        // UI Loading
        const originalText = btnRenameConfirm.innerText;
        btnRenameConfirm.innerText = "处理中...";
        btnRenameConfirm.disabled = true;
        
        // 执行重命名
        const success = await renameFile(oldPath, newPath);
        
        if (success) {
            // 日志
            logSystemAction('RENAME', `Renamed asset`);

            // 如果有关联的 JSON 文件，也一起重命名
            const oldJson = oldPath.replace(ext, '.json');
            const newJson = newPath.replace(ext, '.json');
            
            // 不阻塞主流程
            window.serverIO.checkAccess(oldJson).then(exists => {
                if (exists === true) {
                    window.serverIO.renameFile(oldJson, newJson);
                }
            });
            
            showMessage("成功", "重命名成功", false, 1000);
            renameModal.style.display = 'none';
            
            // 刷新列表
            loadAssetsForCurrentSelection();
        } else {
            showMessage("错误", "重命名失败，可能是名称重复或被占用", true);
        }
        
        btnRenameConfirm.innerText = originalText;
        btnRenameConfirm.disabled = false;
    });
}

if (btnRenameCancel) {
    btnRenameCancel.addEventListener('click', () => {
        renameModal.style.display = 'none';
        itemPendingRename = null;
    });
}

// 点击遮罩关闭
if (renameModal) {
    renameModal.addEventListener('click', (e) => {
        if (e.target === renameModal) {
            renameModal.style.display = 'none';
            itemPendingRename = null;
        }
    });
}

// 加载 CEP 宿主脚本
function loadJSX() {
    const extensionRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
    csInterface.evalScript(`$.evalFile("${extensionRoot}/host/index.jsx")`);
}

// 显示版本号
function initVersionDisplay() {
    try {
        if (!window.serverIO || !window.serverIO.isNodeEnabled) return;
        const path = require('path');
        const fs = require('fs');
        const extensionRoot = csInterface.getSystemPath(SystemPath.EXTENSION);
        const pkgPath = path.join(extensionRoot, 'package.json');
        
        if (fs.existsSync(pkgPath)) {
            const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
            const verEl = document.getElementById('appVersion');
            if (verEl) {
                verEl.innerText = `v${pkg.version}`;
            }
        }
    } catch(e) {
        console.error("Version init failed", e);
    }
}

// 初始化
try {
    console.log("Plugin initializing...");
    // 暂时屏蔽 CSInterface 依赖，防止报错
    // loadJSX(); 
    
    // 暂时屏蔽网络检测，防止阻塞
    // checkNetwork(); 
    
    render(); // 立即渲染 UI
    console.log("UI Rendered");
    
    // 延迟执行网络检测和脚本加载，确保 UI 先出来
    setTimeout(async () => {
        try {
            await loadCategoryConfig(); // 优先加载配置
            loadJSX();
            initVersionDisplay(); // 初始化版本号
            checkNetwork();
        } catch (err) {
            console.error("Delayed init failed:", err);
        }
    }, 1000);
    
} catch (e) {
    console.error("Initialization error:", e);
    // 在页面上显示错误，方便调试
    document.body.innerHTML += `<div style="position:fixed;bottom:0;left:0;right:0;background:red;color:white;padding:10px;font-size:12px;">Init Error: ${e.message}</div>`;
}

// === 系统日志与管理员面板逻辑 ===

// 日志记录函数
async function logSystemAction(actionType, details) {
    if (!window.serverIO || !window.serverIO.isNodeEnabled) return;
    
    try {
        const { getSystemInfo, appendLog, pathUtils } = window.serverIO;
        const sysInfo = getSystemInfo();
        
        const entry = {
            timestamp: new Date().toISOString(),
            user: sysInfo.username,
            hostname: sysInfo.hostname,
            ip: sysInfo.ip,
            action: actionType,
            details: details
        };
        
        // 日志文件路径: NAS_PATH/_SystemLogs/log_YYYY-MM.json
        const date = new Date();
        const monthStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const logDir = pathUtils.join(NAS_PATH, '_SystemLogs');
        const logFile = pathUtils.join(logDir, `log_${monthStr}.json`);
        
        await appendLog(logFile, entry);
        // console.log("Action logged:", entry);
        
    } catch (e) {
        console.error("Logging failed:", e);
    }
}

// 管理员面板相关元素
const adminModal = document.getElementById('adminModal');
const btnAdminClose = document.getElementById('btnAdminClose');
const btnAdminRefresh = document.getElementById('btnAdminRefresh');
const adminLogList = document.getElementById('adminLogList');

// 监听搜索框指令
if (searchInput) {
    // 监听已整合到上方 main listener 中
}

// 打开管理面板
async function openAdminPanel() {
    if (!adminModal) return;
    adminModal.style.display = 'flex';
    await refreshAdminLogs();
}

// 刷新日志
async function refreshAdminLogs() {
    if (!window.serverIO || !window.serverIO.isNodeEnabled) return;
    
    const { readLogs, pathUtils } = window.serverIO;
    
    // 读取当月日志
    const date = new Date();
    const monthStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const logDir = pathUtils.join(NAS_PATH, '_SystemLogs');
    const logFile = pathUtils.join(logDir, `log_${monthStr}.json`);
    
    // 更新界面上显示的路径
    const adminLogPath = document.getElementById('adminLogPath');
    if (adminLogPath) {
        adminLogPath.innerText = `日志存储路径: ${logDir}`;
        adminLogPath.title = logFile; // 悬停显示完整当前日志文件路径
    }

    btnAdminRefresh.innerText = "加载中...";
    const logs = await readLogs(logFile);
    btnAdminRefresh.innerText = "刷新日志";
    
    renderAdminLogList(logs);
}

// 渲染日志列表
function renderAdminLogList(logs) {
    if (!adminLogList) return;
    adminLogList.innerHTML = '';
    
    if (logs.length === 0) {
        adminLogList.innerHTML = '<tr><td colspan="4" style="text-align:center; padding: 20px; color: #666;">暂无日志</td></tr>';
        return;
    }
    
    logs.forEach(log => {
        const tr = document.createElement('tr');
        
        // 格式化时间
        const time = new Date(log.timestamp).toLocaleString();
        
        // 样式类
        let typeClass = '';
        if (log.action === 'DELETE') typeClass = 'log-type-delete';
        else if (log.action === 'RENAME') typeClass = 'log-type-rename';
        else if (log.action === 'IMPORT') typeClass = 'log-type-import';
        else if (log.action === 'COPY') typeClass = 'log-type-copy';
        
        tr.innerHTML = `
            <td>${time}</td>
            <td>${log.user}</td>
            <td class="${typeClass}" style="font-weight:bold;">${log.action}</td>
            <td style="word-break: break-all;">${log.details}</td>
        `;
        adminLogList.appendChild(tr);
    });
}

// 关闭面板
if (btnAdminClose) {
    btnAdminClose.addEventListener('click', () => {
        adminModal.style.display = 'none';
    });
}

// 点击遮罩关闭
if (adminModal) {
    adminModal.addEventListener('click', (e) => {
        if (e.target === adminModal) {
            adminModal.style.display = 'none';
        }
    });
}

// 刷新按钮事件
if (btnAdminRefresh) {
    btnAdminRefresh.addEventListener('click', refreshAdminLogs);
}

// === 缓存清理面板逻辑 ===
const cleanModal = document.getElementById('cleanModal');
const btnCleanClose = document.getElementById('btnCleanClose');
const btnClearCache = document.getElementById('btnClearCache');
const cacheSizeDisplay = document.getElementById('cacheSizeDisplay');
const cachePathDisplay = document.getElementById('cachePathDisplay');

function openCleanPanel() {
    if (!cleanModal) return;
    
    // 显示路径
    if (cachePathDisplay && ThumbnailCache.cacheDir) {
        cachePathDisplay.innerText = ThumbnailCache.cacheDir;
        cachePathDisplay.title = "点击打开目录";
        cachePathDisplay.style.cursor = "pointer";
    }
    
    // 显示大小
    updateCacheSize();
    
    cleanModal.style.display = 'flex';
}

async function updateCacheSize() {
    if (!cacheSizeDisplay) return;
    cacheSizeDisplay.innerText = "计算中...";
    
    const size = await ThumbnailCache.getSize();
    const { formatSize } = window.serverIO;
    cacheSizeDisplay.innerText = formatSize ? formatSize(size) : (size + " bytes");
}

if (btnCleanClose) {
    btnCleanClose.addEventListener('click', () => {
        cleanModal.style.display = 'none';
    });
}

if (btnClearCache) {
    btnClearCache.addEventListener('click', async () => {
        const btn = btnClearCache;
        const originalText = btn.innerText;
        btn.innerText = "清理中...";
        btn.disabled = true;

        try {
            const success = await ThumbnailCache.clearAll();
            if (success) {
                showMessage('成功', '缓存已清空', false, 1500);
                updateCacheSize();
            } else {
                showMessage('错误', '清理失败，请检查日志', true);
            }
        } finally {
            btn.innerText = originalText;
            btn.disabled = false;
        }
    });
}

// 点击遮罩关闭
if (cleanModal) {
    cleanModal.addEventListener('click', (e) => {
        if (e.target === cleanModal) {
            cleanModal.style.display = 'none';
        }
    });
}

if (cachePathDisplay) {
    cachePathDisplay.addEventListener('click', () => {
        if (ThumbnailCache.cacheDir && window.serverIO.isNodeEnabled) {
             try {
                 require('child_process').exec(`explorer "${ThumbnailCache.cacheDir}"`);
             } catch(e) {
                 console.error("Failed to open folder:", e);
             }
        }
    });
}
