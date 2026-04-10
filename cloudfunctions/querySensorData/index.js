// querySensorData/index.js
const cloudbase = require('@cloudbase/node-sdk');

// 初始化实例
const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const sensorCollection = db.collection('SensorData');
const deviceCollection = db.collection('Device'); // ✅ 新增：支持设备信息查询

// 主入口函数
exports.main = async (event, context) => {
  console.log("【函数启动】querySensorData 开始执行");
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
    
    // 2. 解析查询参数（适配 query 页面）
    console.log("【解析后数据】:", inputData);
    
    const { 
      device_id,      // 设备ID
      create_time,    // 创建时间（精确匹配或范围）
      year_month,     // 年月
      day,            // 日
      start_time,     // 开始时间（范围查询）
      end_time,       // 结束时间（范围查询）
      limit = 20,     // 返回条数（为 result 页面优化）
      page = 1,       // 页码
      sort_by = 'create_time',
      sort_order = 'desc',
      include_device_info = false // ✅ 新增：是否包含设备信息
    } = inputData;
    
    // 参数验证
    if (limit < 1 || limit > 1000) {
      return {
        code: 400,
        message: "参数错误：limit 必须在 1-1000 之间",
        error: "Invalid limit parameter"
      };
    }
    
    if (page < 1) {
      return {
        code: 400,
        message: "参数错误：page 必须大于等于 1",
        error: "Invalid page parameter"
      };
    }
    
    // 3. 构建查询条件
    console.log("【构建查询】参数:", { device_id, create_time, year_month, day, limit, page });
    
    let query = sensorCollection.where({});
    
    // 设备ID筛选
    if (device_id && device_id.trim() !== '') {
      query = query.where({ device_id: device_id });
    }
    
    // 创建时间筛选
    if (create_time && create_time.trim() !== '') {
      try {
        const date = new Date(create_time);
        query = query.where({ create_time: db.command.gte(date) });
      } catch (e) {
        console.warn("【时间格式错误】忽略 create_time 参数:", e.message);
      }
    }
    
    // 年月筛选
    if (year_month && year_month.trim() !== '') {
      query = query.where({ year_month: year_month });
    }
    
    // 日筛选
    if (day && !isNaN(day)) {
      query = query.where({ day: parseInt(day) });
    }
    
    // 时间范围筛选（优先使用 start_time/end_time）
    if (start_time || end_time) {
      const timeFilter = {};
      if (start_time && start_time.trim() !== '') {
        timeFilter.create_time = db.command.gte(new Date(start_time));
      }
      if (end_time && end_time.trim() !== '') {
        if (timeFilter.create_time) {
          timeFilter.create_time = timeFilter.create_time.lte(new Date(end_time));
        } else {
          timeFilter.create_time = db.command.lte(new Date(end_time));
        }
      }
      query = query.where(timeFilter);
    }
    
    // 4. 执行查询
    const skip = (page - 1) * limit;
    
    // 查询数据
    const queryResult = await query
      .orderBy(sort_by, sort_order)
      .skip(skip)
      .limit(limit)
      .get();
    
    // 查询总数
    const countResult = await query.count();
    const total = countResult.total || 0;
    
    // 5. 处理查询结果
    const data = queryResult.data.map(item => ({
      id: item._id,
      device_id: item.device_id,
      hcho: item.hcho || 0,
      temperature: item.temperature || 0,
      humidity: item.humidity || 0,
      tvoc: item.tvoc || 0,
      co2: item.co2 || 0,
      server_time: item.server_time,
      create_time: item.create_time,
      year_month: item.year_month,
      day: item.day,
      hour: item.hour
    }));
    
    // 6. ✅ 新增：获取设备信息（如果需要）
    let deviceMap = {};
    if (include_device_info && data.length > 0) {
      const deviceIds = [...new Set(data.map(item => item.device_id))];
      if (deviceIds.length > 0) {
        try {
          const deviceResult = await deviceCollection
            .where({ device_id: db.command.in(deviceIds) })
            .get();
          
          deviceResult.data.forEach(device => {
            deviceMap[device.device_id] = {
              device_name: device.device_name || device.device_id,
              device_type: device.device_type || 'unknown',
              status: device.status || 'offline'
            };
          });
        } catch (deviceErr) {
          console.warn("【获取设备信息失败】", deviceErr.message);
        }
      }
      
      // 将设备信息附加到数据中
      data.forEach(item => {
        item.device_info = deviceMap[item.device_id] || {
          device_name: item.device_id,
          device_type: 'unknown',
          status: 'unknown'
        };
      });
    }
    
    // 7. 计算简单统计数据
    let stats = null;
    if (data.length > 0) {
      const numericFields = ['hcho', 'temperature', 'humidity', 'tvoc', 'co2'];
      stats = {};
      
      numericFields.forEach(field => {
        const values = data
          .filter(d => d[field] !== undefined && d[field] !== null)
          .map(d => Number(d[field]));
        
        if (values.length > 0) {
          stats[field] = {
            avg: (values.reduce((a, b) => a + b, 0) / values.length).toFixed(4),
            max: Math.max(...values).toFixed(4),
            min: Math.min(...values).toFixed(4),
            count: values.length
          };
        }
      });
    }
    
    // 8. 返回标准化响应
    console.log("【查询成功】返回数据条数:", data.length, "总数:", total);
    
    return {
      code: 0,
      message: "数据查询成功",
      data: {
        list: data,
        stats: stats,
        pagination: {
          page: page,
          limit: limit,
          total: total,
          pages: Math.ceil(total / limit) || 1,
          has_more: (page * limit) < total
        },
        query_params: {
          device_id: device_id || 'all',
          create_time: create_time || 'unlimited',
          year_month: year_month || 'unlimited',
          day: day || 'unlimited',
          include_device_info: include_device_info || false
        }
      },
      timestamp: Date.now()
    };
    
  } catch (err) {
    console.error("【查询失败】错误详情:", err);
    
    // 分类错误响应
    if (err.code === 'DATABASE_REQUEST_FAILED') {
      return {
        code: 500,
        message: "数据库查询失败",
        error: err.message,
        suggestion: "请检查数据库连接和权限"
      };
    } else if (err.message && err.message.includes('permission')) {
      return {
        code: 403,
        message: "权限不足",
        error: "当前环境无查询数据权限"
      };
    } else if (err.message && err.message.includes('index')) {
      return {
        code: 400,
        message: "查询条件错误",
        error: err.message,
        suggestion: "请确保查询字段已建立索引"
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