# Team Assets (Internal Asset Library Plugin)

**Team Assets** 是一款专为团队协作设计的 Photoshop (CEP) 扩展插件，旨在解决局域网/NAS 环境下素材管理难、预览慢、检索不便的问题。它集成了素材预览、智能导入、AI 提示词管理以及完善的审计日志功能。

## ✨ 核心功能

### 1. 🎨 素材管理与预览
*   **瀑布流布局**：美观的瀑布流展示，自适应窗口大小。
*   **本地缓存加速**：内置高性能缩略图缓存系统 (Thumbnail Cache)，将远程 NAS 图片缓存至本地，大幅提升二次加载速度。
    *   智能管理：自动监测缓存大小，超过 2GB 自动清理旧文件 (LRU)。
    *   支持手动一键清理。
*   **颜色筛选**：自动提取素材主色调，支持通过颜色筛选器快速查找相关色系素材。

### 2. 🤖 AI 提示词 (Prompt) 管理
*   **专属卡片**：针对 AI 提示词设计的展示卡片，清晰展示 Prompt 内容。
*   **一键复制**：点击即可将 Prompt 复制到剪贴板。
*   **高级编辑**：
    *   **正则批量替换**：支持对 Prompt 中的引号内容进行批量修改。
    *   **智能填充**：支持 `AAA,BBB` 顺序填充模式，自动匹配替换多个引号内的内容。

### 3. 📤 智能导入
*   **一键入库**：在 Photoshop 中打开文档即可一键导入到团队库。
*   **自动处理**：
    *   自动保存 PSD 源文件。
    *   **智能压缩**：自动生成 Web 优化的 JPG 预览图 (Smart Resize + SaveForWeb)，在保证清晰度的同时将体积控制在最小（解决预览图过大问题）。
    *   **元数据生成**：自动提取颜色、生成 JSON 元数据文件。

### 4. 🛡️ 安全与审计
*   **操作日志**：系统自动记录所有关键操作（导入、删除、重命名、复制 Prompt）。
*   **管理员面板**：按月归档日志，支持在插件内直接查看操作记录 (Who, When, What)。
*   **文件保护**：删除操作需二次确认，避免误删。

## 🛠️ 技术栈

*   **前端**: HTML5, CSS3 (Grid/Flex), Vanilla JavaScript
*   **后端**: Node.js (CEP 混合环境)
*   **宿主交互**: Adobe ExtendScript (JSX)
*   **数据存储**: 基于文件系统的 JSON 数据库 (NAS/Local Disk)

## 📂 项目结构

```
com.team.assets/
├── client/              # 前端资源
│   ├── css/             # 样式表
│   ├── js/              # 业务逻辑 (main.js, io.js 等)
│   └── index.html       # 插件入口
├── host/                # 宿主脚本
│   └── index.jsx        # Photoshop 交互逻辑
├── CSXS/                # CEP 配置
│   └── manifest.xml     # 插件清单文件
└── icons/               # 图标资源
```

## 🚀 快速开始

1.  **安装依赖**: 确保系统已安装 Node.js 环境（插件依赖 Node.js 进行文件 IO）。
2.  **部署**: 将 `com.team.assets` 文件夹放置于 Photoshop 扩展目录：
    *   **Windows**: `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\`
    *   **Mac**: `/Library/Application Support/Adobe/CEP/extensions/`
3.  **调试模式**: 如果未签名，需开启 CEP 调试模式 (PlayerDebugMode)。
    *   运行项目根目录下的 `fix_debug_mode.bat` (Windows)。

## 📝 开发日志

*   **v1.0.1**: 修复预览图过大问题，优化正则替换逻辑，增加缓存管理面板。
*   **v1.0.0**: 初始版本发布，包含基础素材管理与 AI Prompt 功能。

## 📄 License

Internal Use Only.
