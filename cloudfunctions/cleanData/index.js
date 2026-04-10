// cleanData/index.js
const cloudbase = require('@cloudbase/node-sdk');

// 初始化实例
const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const _ = db.command;
const sensorCollection = db.collection('SensorData');
const deviceCollection = db.collection('Device'); // ✅ 新增：清理时同步更新Device集合

// 主入口函数
exports.main = async (event, context) => {
  console.log("【函数启动】cleanData 开始执行");
  console.log("【原始事件 Event】类型:", typeof event, "内容:", JSON.stringify(event, null, 2));
  
  try {
    // 1. 统一化输入处理逻辑
    let inputData = null;
    
    // 情况1：网关调用格式
    if (event && event.Param !== undefined) {
      console.log("【检测到网关调用格式】Param 字段存在");
      if (typeof event.Param === 'string') {
        try {
          inputData = JSON.parse(event.Param);
          console.log("【网关格式】从 Param 字符串解析成功:", inputData);
        } catch (parseErr) {
          console.error("【网关格式】Param 解析失败:", parseErr.message);
          inputData = event;
        }
      } else {
        console.log("【网关格式】Param 不是字符串，直接使用");
        inputData = event.Param;
      }
    }
    // 情况2：直接调用格式
    else if (event && typeof event === 'object') {
      console.log("【检测到直接调用格式】");
      inputData = event;
    }
    // 情况3：字符串格式
    else if (event && typeof event === 'string') {
      try {
        inputData = JSON.parse(event);
        console.log("【字符串格式】解析成功:", inputData);
      } catch (e) {
        console.error("【字符串格式】解析失败:", e.message);
        inputData = {};
      }
    } else {
      console.error("【格式错误】无法识别的输入格式");
      return {
        code: 400,
        message: "输入格式错误，期望包含参数的 JSON 对象",
        error: "Unsupported input format"
      };
    }
    
    // 2. 参数验证和提取
    console.log("【解析后数据】:", inputData);
    
    const { 
      days = 5,           // 默认保留5天数据
      device_id = null,    // 可选：按设备ID清理
      confirm = false,     // 安全确认，true时执行删除
      dry_run = true       // ✅ 新增：默认预览模式
    } = inputData;
    
    // 参数验证
    if (days < 0) {
      return {
        code: 400,
        message: "参数错误：days 必须为非负数",
        error: "Invalid days parameter"
      };
    }
    
    // 计算删除截止时间
    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    console.log(`【清理参数】保留最近 ${days} 天数据，截止时间: ${cutoffDate.toISOString()}`);
    
    // 3. 构建查询条件
    let query = sensorCollection.where({
      create_time: db.command.lt(cutoffDate)
    });
    
    // 可选：按设备ID筛选
    if (device_id) {
      query = query.where({ device_id: device_id });
      console.log(`【设备筛选】仅清理设备: ${device_id}`);
    }
    
    // 4. 查询待删除数据
    console.log("【查询待删除数据】...");
    const queryResult = await query.get();
    const toDelete = queryResult.data || [];
    
    console.log(`【查询结果】找到 ${toDelete.length} 条待删除记录`);
    
    if (toDelete.length === 0) {
      return {
        code: 0,
        message: "无数据需要清理",
        data: {
          deleted_count: 0,
          cutoff_date: cutoffDate.toISOString(),
          dry_run: dry_run,
          preview_mode: true
        },
        timestamp: Date.now()
      };
    }
    
    // 5. 安全检查和预览模式
    const shouldExecuteDelete = confirm || !dry_run;
    
    if (!shouldExecuteDelete) {
      console.log("【预览模式】返回待删除数据预览");
      return {
        code: 0,
        message: "预览模式：找到待删除数据，请确认后执行",
        data: {
          preview: toDelete.slice(0, 10).map(item => ({ // 只返回前10条预览
            id: item._id,
            device_id: item.device_id,
            create_time: item.create_time,
            hcho: item.hcho,
            temperature: item.temperature,
            humidity: item.humidity
          })),
          total_to_delete: toDelete.length,
          deleted_count: 0,
          cutoff_date: cutoffDate.toISOString(),
          device_id: device_id || "all",
          dry_run: true,
          preview_mode: true
        },
        suggestion: "调用时传入 confirm: true 或 dry_run: false 以执行实际删除",
        timestamp: Date.now()
      };
    }
    
    // 6. ✅ 新增：清理前统计各设备数据量
    const deviceStats = {};
    toDelete.forEach(item => {
      const deviceId = item.device_id;
      deviceStats[deviceId] = (deviceStats[deviceId] || 0) + 1;
    });
    
    console.log("【设备数据统计】", deviceStats);
    
    // 7. 实际执行删除
    console.log("【执行删除】开始批量删除...");
    const deletePromises = toDelete.map(item => 
      sensorCollection.doc(item._id).remove()
    );
    
    await Promise.all(deletePromises);
    
    console.log(`【删除完成】成功清理 ${toDelete.length} 条记录`);
    
    // 8. ✅ 新增：同步更新Device集合的数据计数
    console.log("【更新Device集合】开始更新数据计数...");
    const deviceUpdatePromises = Object.entries(deviceStats).map(async ([deviceId, deleteCount]) => {
      try {
        // 查询设备当前记录
        const deviceQuery = await deviceCollection
          .where({ device_id: deviceId })
          .get();
        
        if (deviceQuery.data && deviceQuery.data.length > 0) {
          const deviceDoc = deviceQuery.data[0];
          const newCount = Math.max(0, (deviceDoc.total_data_count || 0) - deleteCount);
          
          // 更新设备数据计数
          await deviceCollection.doc(deviceDoc._id).update({
            data: {
              total_data_count: newCount,
              update_time: new Date().toISOString()
            }
          });
          
          console.log(`【设备更新】${deviceId}: 减少 ${deleteCount} 条，新总数: ${newCount}`);
        }
      } catch (updateErr) {
        console.error(`【设备更新失败】${deviceId}:`, updateErr.message);
      }
    });
    
    await Promise.all(deviceUpdatePromises);
    console.log("【Device集合更新完成】");
    
    // 9. 返回标准化响应
    return {
      code: 0,
      message: `数据清理完成，已删除 ${toDelete.length} 条记录`,
      data: {
        deleted_count: toDelete.length,
        cutoff_date: cutoffDate.toISOString(),
        device_id: device_id || "all",
        dry_run: false,
        preview_mode: false,
        device_stats: deviceStats,
        device_collection_updated: true
      },
      timestamp: Date.now()
    };
    
  } catch (err) {
    console.error("【清理失败】错误详情:", err);
    
    // 分类错误响应
    if (err.code === 'DATABASE_REQUEST_FAILED') {
      return {
        code: 500,
        message: "数据库操作失败",
        error: err.message,
        suggestion: "请检查数据库连接和权限"
      };
    } else if (err.message && err.message.includes('permission')) {
      return {
        code: 403,
        message: "权限不足",
        error: "当前环境无删除数据权限"
      };
    } else {
      return {
        code: 500,
        message: "服务器内部错误",
        error: err.message,
        timestamp: Date.now()
      };
    }
  }
};