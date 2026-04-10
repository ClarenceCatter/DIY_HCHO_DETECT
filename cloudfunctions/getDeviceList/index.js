// getDeviceList/index.js
const cloudbase = require('@cloudbase/node-sdk');

// 初始化实例
const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const deviceCollection = db.collection('Device');

// 主入口函数
exports.main = async (event, context) => {
  console.log("【函数启动】getDeviceList 开始执行");
  console.log("【请求参数】", event);
  
  try {
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const fiveMinutesAgoISO = fiveMinutesAgo.toISOString();
    
    console.log("【在线判定时间】5分钟前:", fiveMinutesAgoISO);
    
    // 1. 查询所有设备
    const deviceQuery = await deviceCollection
      .orderBy('last_data_time', 'desc')
      .get();
    
    const devices = deviceQuery.data || [];
    console.log(`【查询结果】共 ${devices.length} 个设备`);
    
    // 2. 计算在线/离线状态
    const onlineDevices = [];
    const offlineDevices = [];
    const allDevices = [];
    
    for (const device of devices) {
      const deviceInfo = {
        _id: device._id,
        device_id: device.device_id || '未知设备',
        device_name: device.device_name || device.device_id || '未命名设备',
        device_type: device.device_type || 'unknown',
        status: device.status || 'offline',
        last_update: device.last_data_time || '无数据',
        data_count: device.total_data_count || 0,
        create_time: device.create_time || '未知',
        last_data: device.last_data || {}
      };
      
      // 判断是否在线（5分钟内有数据）
      if (device.last_data_time && new Date(device.last_data_time) > fiveMinutesAgo) {
        deviceInfo.is_online = true;
        deviceInfo.status = 'online';
        onlineDevices.push(deviceInfo);
      } else {
        deviceInfo.is_online = false;
        deviceInfo.status = 'offline';
        offlineDevices.push(deviceInfo);
      }
      
      allDevices.push(deviceInfo);
    }
    
    // 3. 返回格式化的设备列表
    return {
      code: 0,
      message: "获取设备列表成功",
      data: {
        // 按状态分类的列表
        devices: allDevices,
        online_devices: onlineDevices,
        offline_devices: offlineDevices,
        
        // 统计信息
        summary: {
          total: devices.length,
          online: onlineDevices.length,
          offline: offlineDevices.length,
          online_percentage: devices.length > 0 ? 
            Math.round((onlineDevices.length / devices.length) * 100) : 0
        },
        
        // 时间信息
        query_time: now.toISOString(),
        check_time: fiveMinutesAgoISO
      },
      timestamp: now.getTime()
    };
    
  } catch (err) {
    console.error("【查询失败】错误详情:", err);
    
    // 分类错误响应
    if (err.message && err.message.includes('Collection')) {
      return {
        code: 404,
        message: "Device集合不存在",
        suggestion: "请先运行saveData云函数创建Device集合，或手动创建",
        error: err.message
      };
    } else if (err.message && err.message.includes('permission')) {
      return {
        code: 403,
        message: "权限不足",
        error: "当前环境无查询Device集合权限"
      };
    } else {
      return {
        code: 500,
        message: "查询设备列表失败",
        error: err.message,
        timestamp: Date.now()
      };
    }
  }
};