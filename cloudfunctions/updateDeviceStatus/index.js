// updateDeviceStatus/index.js
const cloudbase = require('@cloudbase/node-sdk');

// 初始化实例
const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const deviceCollection = db.collection('Device');

// 主入口函数
exports.main = async (event, context) => {
  console.log("【函数启动】updateDeviceStatus 开始执行");
  console.log("【执行时间】", new Date().toISOString());
  
  try {
    const now = new Date();
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const fiveMinutesAgoISO = fiveMinutesAgo.toISOString();
    
    console.log("【时间范围】5分钟前:", fiveMinutesAgoISO);
    
    // 1. 查询所有设备
    const deviceQuery = await deviceCollection
      .orderBy('last_data_time', 'desc')
      .get();
    
    const devices = deviceQuery.data || [];
    console.log(`【查询到设备】共 ${devices.length} 个设备`);
    
    if (devices.length === 0) {
      return {
        code: 0,
        message: "无设备需要更新",
        timestamp: now.toISOString()
      };
    }
    
    // 2. 统计变量
    let updatedCount = 0;
    let onlineCount = 0;
    let offlineCount = 0;
    
    // 3. 检查并更新每个设备状态
    for (const device of devices) {
      const lastDataTime = device.last_data_time;
      let newStatus = 'offline';
      
      if (lastDataTime) {
        const lastDataDate = new Date(lastDataTime);
        newStatus = lastDataDate > fiveMinutesAgo ? 'online' : 'offline';
      }
      
      // 只在状态变化时更新
      if (device.status !== newStatus) {
        try {
          await deviceCollection.doc(device._id).update({
            data: {
              status: newStatus,
              last_check_time: now.toISOString()
            }
          });
          
          updatedCount++;
          console.log(`【设备状态更新】${device.device_id}: ${device.status} -> ${newStatus}`);
        } catch (updateErr) {
          console.error(`【更新失败】设备 ${device.device_id}:`, updateErr.message);
        }
      } else {
        console.log(`【设备状态未变】${device.device_id}: ${newStatus} (无变化)`);
      }
      
      // 统计
      if (newStatus === 'online') {
        onlineCount++;
      } else {
        offlineCount++;
      }
    }
    
    // 4. 返回结果
    return {
      code: 0,
      message: "设备状态更新完成",
      data: {
        total_devices: devices.length,
        online_count: onlineCount,
        offline_count: offlineCount,
        updated_count: updatedCount,
        check_time: now.toISOString()
      },
      timestamp: now.getTime()
    };
    
  } catch (err) {
    console.error("【更新失败】错误详情:", err);
    
    return {
      code: 500,
      message: "设备状态更新失败",
      error: err.message,
      timestamp: Date.now()
    };
  }
};