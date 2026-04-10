// saveData/index.js
const cloudbase = require('@cloudbase/node-sdk');

// 初始化实例
const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const _ = db.command;
const sensorCollection = db.collection('SensorData');
const deviceCollection = db.collection('Device');

// 主入口函数
exports.main = async (event, context) => {
  console.log("【函数启动】saveData 开始执行");
  console.log("【原始事件 Event】类型:", typeof event, "内容:", JSON.stringify(event, null, 2));
  
  try {
    // 1. 统一化输入处理逻辑
    let sensorData = null;
    
    // 情况1：网关调用格式（您的 gateway_server.py 格式）
    if (event && event.Param !== undefined) {
      console.log("【检测到网关调用格式】Param 字段存在");
      if (typeof event.Param === 'string') {
        try {
          sensorData = JSON.parse(event.Param);
          console.log("【网关格式】从 Param 字符串解析成功:", sensorData);
        } catch (parseErr) {
          console.error("【网关格式】Param 解析失败:", parseErr.message);
          sensorData = event;
        }
      } else {
        console.log("【网关格式】Param 不是字符串，直接使用");
        sensorData = event.Param;
      }
    }
    // 情况2：直接调用格式（如测试工具、小程序直接调用）
    else if (event && typeof event === 'object') {
      console.log("【检测到直接调用格式】");
      sensorData = event;
    }
    // 情况3：字符串格式
    else if (event && typeof event === 'string') {
      try {
        sensorData = JSON.parse(event);
        console.log("【字符串格式】解析成功:", sensorData);
      } catch (e) {
        console.error("【字符串格式】解析失败:", e.message);
        sensorData = {};
      }
    } else {
      console.error("【格式错误】无法识别的输入格式");
      return {
        code: 400,
        msg: "输入格式错误，期望包含传感器数据的 JSON 对象",
        error: "Unsupported input format"
      };
    }
    
    // 2. 数据验证和提取
    console.log("【解析后数据】:", sensorData);
    
    // 移除网关添加的字段（如果有）
    if (sensorData.gateway_time !== undefined) {
      console.log("【移除网关字段】去除 gateway_time, gateway_ip");
      delete sensorData.gateway_time;
      delete sensorData.gateway_ip;
    }
    
    // 提取TVOC传感器字段
    const hcho = parseFloat(sensorData.hcho) || 0;
    const temperature = parseFloat(sensorData.temperature) || 0;
    const humidity = parseFloat(sensorData.humidity) || 0;
    const tvoc = parseFloat(sensorData.tvoc) || 0; // 总挥发性有机物浓度
    const co2 = parseFloat(sensorData.co2) || 0;
    const device_id = sensorData.device_id ? String(sensorData.device_id) : 'unknown_device';
    
    // 数据范围验证
    if (hcho < 0 || hcho > 10) {
      console.warn("【数据警告】hcho 值超出合理范围:", hcho);
    }
    if (temperature < -50 || temperature > 100) {
      console.warn("【数据警告】temperature 值超出合理范围:", temperature);
    }
    if (humidity < 0 || humidity > 100) {
      console.warn("【数据警告】humidity 值超出合理范围:", humidity);
    }
    if (tvoc < 0 || tvoc > 1000) {  // 假设TVOC范围0-1000 mg/m³
      console.warn("【数据警告】tvoc 值超出合理范围:", tvoc);
    }
    if (co2 < 0 || co2 > 10000) {   // 假设CO2范围0-10000 ppm
      console.warn("【数据警告】co2 值超出合理范围:", co2);
    }
    
    // 3. 生成服务器时间
    const now = new Date();
    const server_time = now.toISOString();
    const create_time = now;
    
    // 4. 构建SensorData集合文档
    const sensorDoc = {
      hcho: Number(hcho.toFixed(4)),
      temperature: Number(temperature.toFixed(2)),
      humidity: Number(humidity.toFixed(2)),
      device_id: device_id,
      tvoc: Number(tvoc.toFixed(4)),
      co2: Number(co2.toFixed(2)),            
      server_time: server_time,
      create_time: create_time,
      _openid: sensorData._openid || null,
      user_id: sensorData.user_id || null,
      year_month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
      day: now.getDate(),
      hour: now.getHours()
    };
    
    console.log("【准备写入SensorData】文档:", JSON.stringify(sensorDoc, null, 2));
    
    // 5. 写入SensorData集合
    const sensorResult = await sensorCollection.add(sensorDoc);
    console.log("【SensorData写入成功】文档ID:", sensorResult.id, "插入时间:", server_time);
    
    // 6. ✅ 新增：同步更新Device集合
    const deviceUpdateData = {
      device_id: device_id,
      device_name: `${device_id}传感器`,
      device_type: 'VOC_Sensor',
      status: 'online',
      last_data_time: server_time,
      last_data: {
        hcho: sensorDoc.hcho,
        temperature: sensorDoc.temperature,
        humidity: sensorDoc.humidity,
        tvoc: sensorDoc.tvoc,
        co2: sensorDoc.co2
      },
      update_time: server_time
    };
    
    console.log("【准备更新Device集合】", deviceUpdateData);
    
    // 检查设备是否已存在
    const deviceQuery = await deviceCollection.where({
      device_id: device_id
    }).get();
    
    let deviceUpdateResult;
    if (deviceQuery.data && deviceQuery.data.length > 0) {
      // 设备已存在，更新记录
      const deviceId = deviceQuery.data[0]._id;
      deviceUpdateResult = await deviceCollection.doc(deviceId).update({
        data: {
          ...deviceUpdateData,
          total_data_count: _.inc(1)
        }
      });
      console.log("【Device更新成功】设备ID:", deviceId);
    } else {
      // 设备不存在，创建新设备
      const newDeviceDoc = {
        ...deviceUpdateData,
        create_time: server_time,
        total_data_count: 1
      };
      deviceUpdateResult = await deviceCollection.add(newDeviceDoc);
      console.log("【Device创建成功】新设备ID:", deviceUpdateResult.id);
    }
    
    // 7. 返回标准化的成功响应
    return {
      code: 0,
      message: "数据保存成功",
      data: {
        sensor_id: sensorResult.id,
        device_updated: true,
        sensor_data: {
          hcho: sensorDoc.hcho,
          temperature: sensorDoc.temperature,
          humidity: sensorDoc.humidity,
          tvoc: sensorDoc.tvoc,
          co2: sensorDoc.co2,
          device_id: sensorDoc.device_id
        }
      },
      timestamp: Date.now()
    };
    
  } catch (err) {
    console.error("【保存失败】错误详情:", err);
    
    // 分类错误响应
    if (err.code === 'DATABASE_REQUEST_FAILED') {
      return {
        code: 500,
        message: "数据库写入失败",
        error: err.message,
        suggestion: "请检查数据库连接和权限"
      };
    } else if (err.message && err.message.includes('permission')) {
      return {
        code: 403,
        message: "权限不足",
        error: "当前环境无写入数据库权限"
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