// addTestData/index.js
const cloud = require('wx-server-sdk');
cloud.init({ 
  env: cloud.DYNAMIC_CURRENT_ENV 
});

const db = cloud.database();
const _ = db.command;
const sensorCollection = db.collection('SensorData');
const deviceCollection = db.collection('Device');

// 生成指定范围内的随机数
function getRandomValue(min, max, decimals = 4) {
  const value = min + Math.random() * (max - min);
  return Number(value.toFixed(decimals));
}

// 生成满足 hcho < tvoc 条件的随机数
function getValidSensorValues() {
  let hcho, tvoc;
  
  // 确保 hcho < tvoc
  do {
    hcho = getRandomValue(0, 0.1, 4);    // HCHO: 0-0.1 mg/m³
    tvoc = getRandomValue(0, 1, 4);      // TVOC: 0-1 mg/m³
  } while (hcho >= tvoc);  // 如果 hcho >= tvoc，重新生成
  
  return { hcho, tvoc };
}

exports.main = async (event, context) => {
  console.log("【定时触发器启动】addTestData 开始执行 - 单条数据模式");
  
  try {
    const now = new Date();
    
    console.log("【生成单条模拟数据】");
    console.log("温度范围: 10-20℃, 湿度范围: 10-50%, HCHO范围: 0-0.5mg/m³, HCHO<TVOC");
    console.log("TVOC范围: 0-1mg/m³, CO2范围: 300-500ppm");
    
    // 生成满足 hcho < tvoc 条件的传感器值
    const { hcho, tvoc } = getValidSensorValues();
    
    const testRecord = {
      device_id: '21VOC_Device_01',
      hcho: hcho,  // 确保 hcho < tvoc
      temperature: getRandomValue(10, 20, 2),   // 温度: 10-20℃
      humidity: getRandomValue(10, 50, 2),      // 湿度: 10-50%
      tvoc: tvoc,  // 确保 tvoc > hcho
      co2: getRandomValue(300, 500, 2),         // CO2: 300-500 ppm
      server_time: now.toISOString(),
      create_time: now,
      year_month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
      day: now.getDate(),
      hour: now.getHours(),
      minute: now.getMinutes(),
      second: now.getSeconds()
    };
    
    console.log("【生成数据详情】", {
      时间: now.toLocaleString(),
      设备: testRecord.device_id,
      甲醛: `${testRecord.hcho} mg/m³`,
      TVOC: `${testRecord.tvoc} mg/m³`,
      温度: `${testRecord.temperature} ℃`,
      湿度: `${testRecord.humidity} %`,
      CO2: `${testRecord.co2} ppm`,
      HCHO小于TVOC: testRecord.hcho < testRecord.tvoc
    });
    
    console.log("【开始插入数据】");
    
    try {
      // 1. 插入SensorData集合
      const sensorResult = await sensorCollection.add({ data: testRecord });
      console.log(`✅ SensorData插入成功: ${sensorResult._id}`);
      
      // 2. 更新Device集合
      const deviceUpdateData = {
        device_id: testRecord.device_id,
        device_name: '21VOC传感器',
        device_type: 'VOC_Sensor',
        status: 'online',
        last_data_time: testRecord.server_time,
        last_data: {
          hcho: testRecord.hcho,
          temperature: testRecord.temperature,
          humidity: testRecord.humidity,
          tvoc: testRecord.tvoc,
          co2: testRecord.co2
        },
        update_time: testRecord.server_time
      };
      
      // 检查设备是否存在
      const deviceQuery = await deviceCollection
        .where({ device_id: testRecord.device_id })
        .get();
      
      if (deviceQuery.data && deviceQuery.data.length > 0) {
        await deviceCollection.doc(deviceQuery.data[0]._id).update({
          data: {
            ...deviceUpdateData,
            total_data_count: _.inc(1)
          }
        });
        console.log(`✅ Device更新成功`);
      } else {
        await deviceCollection.add({
          data: {
            ...deviceUpdateData,
            create_time: testRecord.server_time,
            total_data_count: 1
          }
        });
        console.log(`✅ Device创建成功`);
      }
      
      console.log("\n【单条数据插入完成】");
      
      return {
        code: 0,
        message: "定时数据添加成功",
        data: {
          device_id: testRecord.device_id,
          timestamp: testRecord.server_time,
          sensor_data: {
            hcho: testRecord.hcho,
            tvoc: testRecord.tvoc,
            temperature: testRecord.temperature,
            humidity: testRecord.humidity,
            co2: testRecord.co2
          },
          validation: {
            hcho_less_than_tvoc: testRecord.hcho < testRecord.tvoc,
            hcho_percentage_of_tvoc: ((testRecord.hcho / testRecord.tvoc) * 100).toFixed(2) + '%'
          }
        },
        timestamp: new Date().toISOString()
      };
      
    } catch (insertErr) {
      console.error(`❌ 数据插入失败:`, insertErr.message);
      return { 
        code: 500, 
        message: "数据插入失败", 
        error: insertErr.message 
      };
    }
    
  } catch (err) {
    console.error("【函数执行失败】", err);
    
    return {
      code: 500,
      message: "添加测试数据失败: " + err.message,
      error: err.message,
      timestamp: new Date().toISOString()
    };
  }
};