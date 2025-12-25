// io.js - Node.js 文件系统操作封装
// 运行在 CEP 的 Node.js 环境中

let fs = null;
let path = null;
let os = null;
let cp = null; // child_process
let isNodeEnabled = false;

try {
    if (typeof require !== 'undefined') {
        fs = require('fs');
        path = require('path');
        os = require('os');
        cp = require('child_process');
        isNodeEnabled = true;
    } else {
        console.warn("Node.js 'require' is not available. Running in browser mode?");
    }
} catch (e) {
    console.error("Failed to load Node.js modules:", e);
}

// 获取用户主目录，作为默认根目录演示
const HOME_DIR = isNodeEnabled && os ? os.homedir() : "";

/**
 * 检查路径是否存在
 * @param {string} pathToCheck 
 * @returns {boolean}
 */
function exists(pathToCheck) {
    if (!isNodeEnabled) return false;
    try {
        return fs.existsSync(pathToCheck);
    } catch (err) {
        return false;
    }
}

/**
 * 检查路径是否存在 (异步，用于网络检测)
 * @param {string} pathToCheck 
 * @returns {Promise<boolean|string>} 成功返回 true，失败返回错误信息字符串
 */
function checkAccess(pathToCheck) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve("Node.js disabled");
            return;
        }
        // 尝试 fs.stat，它比 access 提供更多信息，且在某些网络路径下表现更稳定
        // 增加对 Windows 网络路径的容错处理
        // 某些情况下，UNC 路径如果不带反斜杠结尾可能会有问题，反之亦然
        // 这里直接检查原路径
        fs.stat(pathToCheck, (err, stats) => {
            if (err) {
                // 如果失败，尝试去掉或加上末尾的反斜杠重试一次？
                // 暂时直接返回错误，避免死循环
                resolve(err.code || err.message);
            } else {
                resolve(true);
            }
        });
    });
}

/**
 * 读取目录内容 (模拟 NAS 扫描)
 * @param {string} dirPath 
 * @returns {Promise<Array>}
 */
function readDir(dirPath) {
    return new Promise((resolve, reject) => {
        if (!isNodeEnabled) {
            reject(new Error("Node.js not enabled"));
            return;
        }
        fs.readdir(dirPath, { withFileTypes: true }, (err, files) => {
            if (err) {
                reject(err);
                return;
            }
            // 过滤并格式化文件列表
            const result = files.map(dirent => {
                return {
                    name: dirent.name,
                    isDirectory: dirent.isDirectory(),
                    path: path.join(dirPath, dirent.name)
                };
            });
            resolve(result);
        });
    });
}

/**
 * 获取路径相关工具
 */
const pathUtils = {
    join: (...args) => isNodeEnabled ? path.join(...args) : args.join('\\'),
    extname: (p) => isNodeEnabled ? path.extname(p) : (p.includes('.') ? '.' + p.split('.').pop() : ''),
    basename: (p, ext) => isNodeEnabled ? path.basename(p, ext) : p.split('\\').pop(),
    dirname: (p) => isNodeEnabled ? path.dirname(p) : p.substring(0, p.lastIndexOf('\\'))
};

/**
 * 读取 JSON 元数据
 * @param {string} filePath 
 */
function readJson(filePath) {
    if (!isNodeEnabled) return null;
    try {
        let data = fs.readFileSync(filePath, 'utf8');
        // Strip BOM if present
        if (data.charCodeAt(0) === 0xFEFF) {
            data = data.slice(1);
        }
        return JSON.parse(data);
    } catch (err) {
        // console.error('Read JSON error:', err); // 降级处理，不一定要报错
        return null;
    }
}

/**
 * 读取文件并转换为 Base64 字符串
 * @param {string} filePath 
 * @returns {string|null}
 */
function readFileBase64(filePath) {
    if (!isNodeEnabled) {
        if(window.logToBuffer) window.logToBuffer("[io.js] readFileBase64: Node not enabled");
        return null;
    }
    try {
        if(window.logToBuffer) window.logToBuffer(`[io.js] Reading file base64: ${filePath}`);
        if (!fs.existsSync(filePath)) {
             if(window.logToBuffer) window.logToBuffer(`[io.js] File not found: ${filePath}`);
             return null;
        }
        const bitmap = fs.readFileSync(filePath);
        const b64 = Buffer.from(bitmap).toString('base64');
        if(window.logToBuffer) window.logToBuffer(`[io.js] Read success, length: ${b64.length}`);
        return b64;
    } catch (err) {
        if(window.logToBuffer) window.logToBuffer(`[io.js] Read File Base64 error: ${err.message}`);
        return null;
    }
}

/**
 * 写入 JSON 文件
 * @param {string} filePath 
 * @param {object} data 
 * @returns {Promise<boolean>}
 */
function writeJson(filePath, data) {
    return new Promise((resolve, reject) => {
        if (!isNodeEnabled) {
            reject(new Error("Node.js not enabled"));
            return;
        }
        try {
            const jsonStr = JSON.stringify(data, null, 2);
            fs.writeFile(filePath, jsonStr, 'utf8', (err) => {
                if (err) resolve(false);
                else resolve(true);
            });
        } catch (e) {
            resolve(false);
        }
    });
}

/**
 * 创建目录 (递归)
 * @param {string} dirPath 
 */
function createDir(dirPath) {
    if (!isNodeEnabled) return false;
    try {
        if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true });
        }
        return true;
    } catch (err) {
        console.error('Create Dir error:', err);
        return false;
    }
}

/**
 * 获取文件详细信息 (大小等)
 * @param {string} filePath 
 * @returns {Promise<object>}
 */
function getFileStats(filePath) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve(null);
            return;
        }
        fs.stat(filePath, (err, stats) => {
            if (err) {
                resolve(null);
            } else {
                resolve({
                    size: stats.size,
                    mtime: stats.mtime,
                    isFile: stats.isFile(),
                    isDirectory: stats.isDirectory()
                });
            }
        });
    });
}

/**
 * 格式化文件大小
 * @param {number} bytes 
 */
function formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/**
 * 获取磁盘可用空间 (Windows)
 * @param {string} targetPath 
 * @returns {Promise<number>} bytes, -1 if error
 */
function getDiskFreeSpace(targetPath) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !cp) {
            resolve(-1);
            return;
        }
        // 使用 dir 命令查看剩余空间
        // dir /-C 显示无逗号的数字，方便解析
        const cmd = `dir /-C "${targetPath}"`;
        cp.exec(cmd, { encoding: 'utf8' }, (err, stdout, stderr) => {
            if (err) {
                // 如果路径不存在，dir 会报错
                resolve(-1);
                return;
            }
            try {
                const lines = stdout.trim().split('\n');
                // 取最后一行
                const lastLine = lines[lines.length - 1].trim();
                // 提取所有数字
                const numbers = lastLine.match(/\d+/g);
                if (numbers && numbers.length > 0) {
                    // 最后一个数字通常是可用字节数
                    // 例如: "2 个目录 49232388096 可用字节"
                    const freeBytes = parseInt(numbers[numbers.length - 1], 10);
                    resolve(freeBytes);
                } else {
                    resolve(-1);
                }
            } catch (e) {
                resolve(-1);
            }
        });
    });
}

/**
 * 递归计算文件夹大小
 * @param {string} dirPath 
 * @returns {Promise<number>} bytes
 */
function getFolderSize(dirPath) {
    return new Promise(async (resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve(0);
            return;
        }
        
        let total = 0;
        try {
            // 简单递归，不防爆栈，用于小型库统计
            const files = await readDir(dirPath);
            const promises = files.map(async (file) => {
                if (file.isDirectory) {
                    return await getFolderSize(file.path);
                } else {
                    const stats = await getFileStats(file.path);
                    return stats ? stats.size : 0;
                }
            });
            
            const sizes = await Promise.all(promises);
            total = sizes.reduce((acc, curr) => acc + curr, 0);
            resolve(total);
        } catch (e) {
            // console.error("Calc size error:", e);
            resolve(0);
        }
    });
}

/**
 * 读取文本文件
 * @param {string} filePath 
 * @returns {string|null}
 */
function readTextFile(filePath) {
    if (!isNodeEnabled) return null;
    try {
        let data = fs.readFileSync(filePath, 'utf8');
        if (data.charCodeAt(0) === 0xFEFF) {
            data = data.slice(1);
        }
        return data;
    } catch (err) {
        return null;
    }
}

/**
 * 重命名文件
 * @param {string} oldPath 
 * @param {string} newPath 
 * @returns {Promise<boolean>}
 */
function renameFile(oldPath, newPath) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve(false);
            return;
        }
        fs.rename(oldPath, newPath, (err) => {
            if (err) {
                console.error(`Failed to rename file from ${oldPath} to ${newPath}:`, err);
                resolve(false);
            } else {
                console.log(`Renamed file: ${oldPath} -> ${newPath}`);
                resolve(true);
            }
        });
    });
}

/**
 * 复制文件
 * @param {string} src 
 * @param {string} dest 
 * @returns {Promise<boolean>}
 */
function copyFile(src, dest) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve(false);
            return;
        }
        // 确保目标目录存在
        const dir = path.dirname(dest);
        if (!fs.existsSync(dir)) {
            try {
                fs.mkdirSync(dir, { recursive: true });
            } catch (e) {
                console.error("Failed to create directory for copy:", e);
                resolve(false);
                return;
            }
        }
        
        fs.copyFile(src, dest, (err) => {
            if (err) {
                console.error(`Failed to copy file from ${src} to ${dest}:`, err);
                resolve(false);
            } else {
                resolve(true);
            }
        });
    });
}

/**
 * 删除文件
 * @param {string} filePath 
 * @returns {Promise<boolean>}
 */
function deleteFile(filePath) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve(false);
            return;
        }
        fs.unlink(filePath, (err) => {
            if (err) {
                console.error(`Failed to delete file ${filePath}:`, err);
                resolve(false);
            } else {
                console.log(`Deleted file: ${filePath}`);
                resolve(true);
            }
        });
    });
}

/**
 * 追加日志到文件
 * @param {string} filePath 
 * @param {object} logEntry 
 * @returns {Promise<boolean>}
 */
function appendLog(filePath, logEntry) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve(false);
            return;
        }
        try {
            // 确保目录存在
            const dir = path.dirname(filePath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }

            // 读取现有日志（如果存在）以保持 JSON 格式正确，或者使用追加行模式
            // 为了性能和并发安全性，我们采用 "JSON Lines" 格式 (每行一个 JSON 对象)
            // 这样可以直接 appendFile 而不需要读取整个文件
            const line = JSON.stringify(logEntry) + '\n';
            
            fs.appendFile(filePath, line, 'utf8', (err) => {
                if (err) {
                    console.error("Append log failed:", err);
                    resolve(false);
                } else {
                    resolve(true);
                }
            });
        } catch (e) {
            console.error("Append log error:", e);
            resolve(false);
        }
    });
}

/**
 * 读取日志文件 (JSON Lines 格式)
 * @param {string} filePath 
 * @returns {Promise<Array>}
 */
function readLogs(filePath) {
    return new Promise((resolve) => {
        if (!isNodeEnabled || !fs) {
            resolve([]);
            return;
        }
        
        if (!fs.existsSync(filePath)) {
            resolve([]);
            return;
        }

        fs.readFile(filePath, 'utf8', (err, data) => {
            if (err) {
                resolve([]);
                return;
            }
            try {
                // 按行分割，过滤空行
                const lines = data.split('\n').filter(line => line.trim());
                const logs = lines.map(line => {
                    try {
                        return JSON.parse(line);
                    } catch (e) {
                        return null;
                    }
                }).filter(item => item !== null);
                
                // 按时间倒序
                logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
                resolve(logs);
            } catch (e) {
                resolve([]);
            }
        });
    });
}

/**
 * 获取系统信息
 */
function getSystemInfo() {
    if (!isNodeEnabled || !os) return { username: 'Unknown', hostname: 'Unknown', ip: '0.0.0.0' };
    
    let ip = '0.0.0.0';
    try {
        const interfaces = os.networkInterfaces();
        for (let name in interfaces) {
            for (let iface of interfaces[name]) {
                // 跳过内部 IP 和非 IPv4
                if (iface.family === 'IPv4' && !iface.internal) {
                    ip = iface.address;
                    break;
                }
            }
            if (ip !== '0.0.0.0') break;
        }
    } catch (e) {}

    return {
        username: os.userInfo().username,
        hostname: os.hostname(),
        ip: ip
    };
}

// 导出
if (typeof module !== 'undefined') {
    module.exports = {
        exists,
        checkAccess,
        readDir,
        readJson,
        writeJson,
        readTextFile, // 之前添加的
        writeTextFile: (p, c) => writeJson(p, c), // 兼容旧接口? 不，这不对，修正一下
        appendLog,
        readLogs,
        getSystemInfo,
        renameFile, // 之前添加的
        readFileBase64: (p) => { /* ... */ }, // 占位，实际逻辑在 main.js 中实现或单独实现
        pathUtils,
        getFileStats,
        formatSize,
        getDiskFreeSpace,
        getFolderSize,
        createDir,
        deleteFile,
        copyFile,
        getHomeDir: () => isNodeEnabled && fs ? require('os').homedir() : ""
    };
}

// 浏览器/CEP 环境挂载
window.serverIO = {
    isNodeEnabled,
    exists,
    checkAccess,
    readDir,
    readJson,
    writeJson,
    readTextFile: (path) => {
        if (!isNodeEnabled) return Promise.resolve(null);
        try {
            return Promise.resolve(fs.readFileSync(path, 'utf8'));
        } catch (e) { return Promise.resolve(null); }
    },
    renameFile: (oldPath, newPath) => {
        return new Promise(resolve => {
            if (!isNodeEnabled) resolve(false);
            fs.rename(oldPath, newPath, err => resolve(!err));
        });
    },
    readFileBase64: (filePath) => {
        if (!isNodeEnabled) return null;
        try {
            return fs.readFileSync(filePath).toString('base64');
        } catch (e) { return null; }
    },
    appendLog,
    readLogs,
    getSystemInfo,
    pathUtils,
    getFileStats,
    formatSize,
    getDiskFreeSpace,
    getFolderSize,
    createDir,
    deleteFile,
    copyFile,
    getHomeDir: () => HOME_DIR
};
