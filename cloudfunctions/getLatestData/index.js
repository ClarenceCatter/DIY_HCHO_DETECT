// getLatestData/index.js
const cloudbase = require('@cloudbase/node-sdk');

// 初始化实例
const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const _ = db.command;
const $ = db.command.aggregate;  // ✅ 新增：定义$聚合操作符
const sensorCollection = db.collection('SensorData');
const deviceCollection = db.collection('Device');  // ✅ 新增：Device集合

// 主入口函数
exports.main = async (event, context) => {
  console.log("【函数启动】getLatestData 开始执行");
  console.log("【原始事件 Event】类型:", typeof event, "内容:", JSON.stringify(event, null, 2));
  
  try {
    // 1. 统一化输入处理逻辑
    let inputData = null;
    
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
    } else if (event && typeof event === 'object') {
      console.log("【检测到直接调用格式】");
      inputData = event;
    } else if (event && typeof event === 'string') {
      try {
        inputData = JSON.parse(event);
        console.log("【字符串格式】解析成功:", inputData);
      } catch (e) {
        console.error("【字符串格式】解析失败:", e.message);
        inputData = {};
      }
    } else {
      return {
        code: 400,
        message: "输入格式错误",
        error: "Unsupported input format"
      };
    }
    
    // 2. 参数提取和验证
    console.log("【解析后数据】:", inputData);
    
    const { 
      device_id,           // 设备ID（支持字符串或数组）
      device_ids = [],     // 设备ID数组
      limit_per_device = 5, // 每设备返回的最新记录数
      hours = 5           // 时间范围：最近几小时
    } = inputData;
    
    console.log("【查询参数】", { device_id, device_ids, limit_per_device, hours });
    
    // 3. 处理设备ID列表
    let targetDeviceIds = [];
    
    if (device_id) {
      targetDeviceIds = [device_id];
    } else if (device_ids && Array.isArray(device_ids) && device_ids.length > 0) {
      targetDeviceIds = device_ids;
    } else {
      // ✅ 优化：优先从Device集合获取设备列表
      console.log("【未指定设备】查询所有设备");
      try {
        // 首先尝试从Device集合获取设备
        const deviceResult = await deviceCollection
          .field({ device_id: true })
          .get();
        
        if (deviceResult.data && deviceResult.data.length > 0) {
          targetDeviceIds = deviceResult.data.map(item => item.device_id);
          console.log("【从Device集合发现设备】", targetDeviceIds);
        } else {
          // 如果Device集合为空，从SensorData查询
          const distinctResult = await sensorCollection
            .aggregate()
            .group({
              _id: '$device_id',
              device_id: $.first('$device_id')
            })
            .end();
          
          targetDeviceIds = distinctResult.data.map(item => item.device_id) || [];
          console.log("【从SensorData发现设备】", targetDeviceIds);
        }
      } catch (distinctErr) {
        console.error("【聚合查询失败】", distinctErr);
        // 如果聚合失败，回退到简单查询
        const fallbackQuery = await sensorCollection
          .field({ device_id: true })
          .limit(100)
          .get();
        
        // 手动去重
        const deviceSet = new Set();
        fallbackQuery.data.forEach(item => {
          if (item.device_id) deviceSet.add(item.device_id);
        });
        targetDeviceIds = Array.from(deviceSet);
        console.log("【回退查询发现设备】", targetDeviceIds);
      }
    }
    
    if (targetDeviceIds.length === 0) {
      console.log("【无设备数据】返回空结果");
      return {
        code: 0,
        message: "未发现任何设备数据",
        data: {
          devices: [],
          total_count: 0,
          chart_data: []  // 为 index 页面准备的图表数据
        },
        timestamp: Date.now()
      };
    }
    
    // 4. 为 index 页面准备图表数据
    let chartData = [];
    if (targetDeviceIds.length > 0) {
      const targetDeviceId = targetDeviceIds[0];  // 取第一个设备
      console.log("【为图表准备数据】取设备:", targetDeviceId, "小时数:", hours);
      
      // 计算时间范围
      const endTime = new Date();
      const startTime = new Date(endTime.getTime() - hours * 60 * 60 * 1000);
      
      const chartQuery = await sensorCollection
        .where({
          device_id: targetDeviceId,
          create_time: db.command.gte(startTime)
        })
        .orderBy('create_time', 'desc')
        .limit(limit_per_device)
        .get();
      
      chartData = chartQuery.data.map(item => ({
        id: item._id,
        device_id: item.device_id,
        hcho: item.hcho || 0,
        temperature: item.temperature || 0,
        humidity: item.humidity || 0,
        tvoc: item.tvoc || 0,
        co2: item.co2 || 0,
        server_time: item.server_time,
        create_time: item.create_time
      }));
    }
    
    // 5. 查询各设备的最新数据
    console.log(`【开始查询】共 ${targetDeviceIds.length} 个设备`);
    const deviceResults = [];
    
    for (const deviceId of targetDeviceIds) {
      try {
        console.log(`【查询设备】${deviceId}`);
        
        // 查询该设备的最新数据
        const queryResult = await sensorCollection
          .where({ device_id: deviceId })
          .orderBy('create_time', 'desc')
          .limit(1)
          .get();
        
        // ✅ 优化：从Device集合获取设备详细信息
        let deviceInfo = {};
        try {
          const deviceQuery = await deviceCollection
            .where({ device_id: deviceId })
            .limit(1)
            .get();
          
          if (deviceQuery.data && deviceQuery.data.length > 0) {
            deviceInfo = deviceQuery.data[0];
          }
        } catch (deviceInfoErr) {
          console.log(`【设备信息查询失败】${deviceId}:`, deviceInfoErr.message);
        }
        
        if (queryResult.data && queryResult.data.length > 0) {
          const latestData = queryResult.data[0];
          
          deviceResults.push({
            device_id: deviceId,
            device_name: deviceInfo.device_name || deviceId,  // 使用Device集合中的名称
            status: deviceInfo.status || 'online',  // 使用Device集合中的状态
            data_count: deviceInfo.total_data_count || queryResult.data.length,
            latest_data: {
              hcho: latestData.hcho || 0,
              temperature: latestData.temperature || 0,
              humidity: latestData.humidity || 0,
              tvoc: latestData.tvoc || 0,
              co2: latestData.co2 || 0,
              server_time: latestData.server_time,
              create_time: latestData.create_time
            },
            last_update: latestData.create_time
          });
        } else {
          deviceResults.push({
            device_id: deviceId,
            device_name: deviceInfo.device_name || deviceId,
            status: deviceInfo.status || 'offline',
            data_count: deviceInfo.total_data_count || 0,
            latest_data: null,
            last_update: null
          });
        }
      } catch (deviceErr) {
        console.error(`【设备查询失败】${deviceId}:`, deviceErr);
        deviceResults.push({
          device_id: deviceId,
          device_name: deviceId,
          status: 'error',
          error: deviceErr.message,
          last_update: null
        });
      }
    }
    
    // 6. 计算汇总统计
    const onlineDevices = deviceResults.filter(d => d.status === 'online');
    const offlineDevices = deviceResults.filter(d => d.status === 'offline');
    const errorDevices = deviceResults.filter(d => d.status === 'error');
    
    const summary = {
      total_devices: deviceResults.length,
      online: onlineDevices.length,
      offline: offlineDevices.length,
      error: errorDevices.length
    };
    
    // 7. 返回标准化响应
    console.log("【查询成功】返回设备数:", deviceResults.length, "图表数据点:", chartData.length);
    
    return {
      code: 0,
      message: "获取最新数据成功",
      data: {
        devices: deviceResults,
        summary: summary,
        chart_data: chartData,
        query_time: new Date().toISOString(),
        query_params: {
          hours: hours,
          limit_per_device: limit_per_device
        }
      },
      timestamp: Date.now()
    };
    
  } catch (err) {
    console.error("【获取失败】错误详情:", err);
    
    return {
      code: 500,
      message: "获取最新数据失败",
      error: err.message,
      timestamp: Date.now()
    };
  }
};