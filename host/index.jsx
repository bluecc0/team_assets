// 核心宿主脚本
// 运行在 Photoshop ExtendScript 环境中

// 模拟路径 (仅用于演示，实际项目中应由 JS 传入真实路径)
// 注意：在实际使用中，path 参数将是完整绝对路径
function openAsCopy(fullPath) {
    try {
        var fileRef = new File(fullPath);
        if (!fileRef.exists) {
            return "ERROR: 文件不存在 " + fullPath;
        }

        // 打开源文件
        var doc = app.open(fileRef);
        
        // 核心安全逻辑: 复制文档
        // 使用 duplicate() 方法复制当前文档
        // 参数: name, mergeLayersOnly
        // 使用 Unicode 编码 \u526F\u672C 代表 "副本" 以避免脚本文件编码导致的乱码问题
        var fileName = fileRef.name;
        // 尝试解码文件名，以防万一它是 URL 编码的
        try { fileName = decodeURI(fileName); } catch(e) {}
        
        var dup = doc.duplicate(fileName.replace(/\.[^\.]+$/, '') + "_\u526F\u672C");
        
        // 核心安全逻辑: 关闭源文件，不保存
        // 切换回源文档进行关闭
        doc.close(SaveOptions.DONOTSAVECHANGES);
        
        return "SUCCESS";
    } catch(e) {
        return "ERROR: " + e.toString();
    }
}

/**
 * 导入功能：保存副本到 NAS 并生成缩略图
 * @param {string} targetPsdPath - PSD 保存目标路径
 * @param {string} targetJpgPath - JPG 缩略图保存目标路径
 */
function importToNas(targetPsdPath, targetJpgPath) {
    // 保存设置
    var originalDialogMode = app.displayDialogs;
    var originalRulerUnits = app.preferences.rulerUnits;
    
    app.displayDialogs = DialogModes.NO;
    app.preferences.rulerUnits = Units.PIXELS; // 强制使用像素单位

    try {
        if (app.documents.length === 0) {
            return "NO_DOC";
        }
        var doc = app.activeDocument;
        
        // 1. 保存 PSD 副本
        var psdOptions = new PhotoshopSaveOptions();
        psdOptions.alphaChannels = true;
        psdOptions.annotations = true;
        psdOptions.embedColorProfile = true;
        psdOptions.layers = true;
        
        doc.saveAs(new File(targetPsdPath), psdOptions, true, Extension.LOWERCASE);
        
        // 2. 生成 JPG 缩略图
        // 复制一份并合并图层
        var dupDoc = doc.duplicate(undefined, true);
        
        // 智能调整大小与裁剪策略：
        // 用户反馈：竖版图片缩放到 800px 高度会变得太窄(看不清)，且通常只需展示顶部
        // 新策略：
        // 1. 宽度优先：如果宽度超过 800px，先将宽度缩放到 800px (保持比例)
        // 2. 高度裁剪：如果缩放后高度仍超过 800px，则直接裁剪掉底部，保留顶部 800px
        
        var maxLimit = 800;
        
        // 1. 限制宽度 (如果宽度很大，先缩宽，高度随之缩小)
        if (dupDoc.width.value > maxLimit) {
            dupDoc.resizeImage(UnitValue(maxLimit, "px"), null, 72, ResampleMethod.BICUBIC);
        }
        
        // 2. 限制高度 (如果高度仍然很高，说明是长竖图，直接裁剪顶部)
        if (dupDoc.height.value > maxLimit) {
            // resizeCanvas(width, height, anchor)
            // AnchorPosition.TOPCENTER: 保持顶部居中
            dupDoc.resizeCanvas(dupDoc.width, UnitValue(maxLimit, "px"), AnchorPosition.TOPCENTER);
        }
        
        // 使用 Save For Web (Export) 导出
        // 优点：自动转换为 sRGB，去除冗余元数据，文件极小
        // 警告：exportDocument 会自动将文件名中的空格转换为连字符(-)，导致文件名不匹配
        // 解决方案：先导出到一个临时文件(使用无空格的安全名称)，然后再重命名回目标文件名
        
        var sfw = new ExportOptionsSaveForWeb();
        sfw.format = SaveDocumentType.JPEG;
        sfw.includeProfile = false; 
        sfw.interlaced = false; 
        sfw.optimized = true;
        sfw.quality = 60; // 60 质量对于预览足够清晰且体积小
        
        var targetFile = new File(targetJpgPath);
        
        // 检查目标路径是否包含空格
        // ExtendScript 的 File 对象在 exportDocument 时行为怪异
        // 我们使用一个临时的全英文无空格路径来规避这个问题
        // 使用时间戳作为临时文件名，确保唯一且无空格
        var tempName = "temp_" + new Date().getTime() + ".jpg";
        var tempFile = new File(targetFile.parent + "/" + tempName);
        
        dupDoc.exportDocument(tempFile, ExportType.SAVEFORWEB, sfw);
        
        // 导出完成后，将临时文件重命名为目标文件名
        if (tempFile.exists) {
            // 如果目标文件已存在，先删除
            if (targetFile.exists) {
                targetFile.remove();
            }
            // 重命名 (rename 返回 true 表示成功)
            var renameSuccess = tempFile.rename(targetFile.name);
            if (!renameSuccess) {
                // 如果重命名失败(极少情况)，尝试复制后删除
                tempFile.copy(targetFile);
                tempFile.remove();
            }
        }
        
        // 关闭临时文档
        dupDoc.close(SaveOptions.DONOTSAVECHANGES);
        
        return "SUCCESS";
    } catch(e) {
        return "ERROR: " + e.toString();
    } finally {
        // 恢复设置
        app.displayDialogs = originalDialogMode;
        app.preferences.rulerUnits = originalRulerUnits;
    }
}



function getActiveDocName() {
    try {
        if (app.documents.length > 0) {
            return app.activeDocument.name;
        }
        return "";
    } catch(e) {
        return "";
    }
}

function selectFolder() {
    var folder = Folder.selectDialog("请选择素材库根目录(共享)");
    if (folder) {
        return folder.fsName;
    }
    return "";
}
