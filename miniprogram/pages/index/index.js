// pages/index/index.js
Page({
  data: {
    // 设备列表 & 状态
    devices: [],
    selectedDeviceIndex: 0,
    onlineCount: 0,
    offlineCount: 0,
    totalDataCount: 0,

    // 传感器数据
    latestData: {}, // 最新传感器数据对象
    latestHcho: 0,
    latestTemp: 0,
    latestHumidity: 0,
    latestTVOC: 0,
    latestCO2: 0,
    latestTime: '暂无',
    
    // 图表相关数据
    deviceData: [], // 折线图原始数据
    chartData: [],  // 处理后的图表数据（每小时平均值）
    
    // 加载状态
    isLoading: false,
    
    // 自动刷新相关
    refreshTimer: null,  // 新增：刷新定时器
    refreshInterval: 10000,  // 新增：刷新间隔10秒（与addTestData同步）

    // Canvas 2D 上下文
    ctx: null,
    canvas: null,
    chartWidth: 0,
    chartHeight: 0,
    pixelRatio: 1
  },

  onLoad: function () {
    console.log('✅ index页面加载');
    this.loadDeviceData();
    this.initCanvas();
    
    // ✅ 新增：启动自动刷新
    this.startAutoRefresh();
  },

  onShow: function () {
    // 页面显示时刷新数据
    this.refreshData();
    
    // ✅ 新增：页面显示时重新启动自动刷新
    this.startAutoRefresh();
  },
  
  onHide: function () {
    // ✅ 新增：页面隐藏时暂停刷新
    this.stopAutoRefresh();
  },
  
  onUnload: function () {
    // ✅ 新增：页面卸载时清理定时器
    this.stopAutoRefresh();
  },

  // 初始化 Canvas
  initCanvas: function () {
    const query = wx.createSelectorQuery().in(this);
    query.select('#hchoChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (res && res[0]) {
          const canvas = res[0].node;
          const ctx = canvas.getContext('2d');
          const dpr = wx.getWindowInfo().pixelRatio || 1;
          const width = res[0].width;
          const height = res[0].height;
          
          canvas.width = width * dpr;
          canvas.height = height * dpr;
          ctx.scale(dpr, dpr);

          this.setData({
            ctx, canvas, chartWidth: width, chartHeight: height, pixelRatio: dpr
          });

          if (this.data.chartData.length > 0) {
            this.renderChart(this.data.chartData);
          } else {
            this.renderEmptyChart();
          }
        }
      });
  },

  // ✅ 新增：启动自动刷新
  startAutoRefresh: function() {
    console.log('🔄 启动自动刷新，间隔:', this.data.refreshInterval, 'ms');
    
    // 先清除已有定时器
    this.stopAutoRefresh();
    
    // 设置新定时器
    const timer = setInterval(() => {
      console.log('⏰ 定时刷新触发，时间:', new Date().toLocaleTimeString());
      
      // 获取当前选中的设备
      const deviceId = this.getCurrentDeviceId();
      
      if (deviceId) {
        console.log(`🔄 定时刷新设备: ${deviceId}`);
        // 只刷新当前设备的数据，避免过多请求
        this.loadDeviceSensorData(deviceId);
      } else {
        // 没有选中设备时，重新加载设备列表
        this.loadDeviceData();
      }
    }, this.data.refreshInterval);
    
    this.setData({ refreshTimer: timer });
  },
  
  // ✅ 新增：停止自动刷新
  stopAutoRefresh: function() {
    if (this.data.refreshTimer) {
      console.log('⏸️ 停止自动刷新');
      clearInterval(this.data.refreshTimer);
      this.setData({ refreshTimer: null });
    }
  },
  
  // ✅ 新增：获取当前选中的设备ID
  getCurrentDeviceId: function() {
    const { devices, selectedDeviceIndex } = this.data;
    if (devices.length > 0 && devices[selectedDeviceIndex]) {
      return devices[selectedDeviceIndex].device_id;
    }
    return null;
  },

  // 1. 加载设备列表（只看在线设备）
  loadDeviceData: function () {
    // 如果已经在加载中，跳过本次刷新
    if (this.data.isLoading) {
      console.log('⏳ 正在加载中，跳过本次刷新');
      return;
    }
    
    console.log('📡 加载设备列表数据');
    this.setData({ isLoading: true });

    wx.cloud.callFunction({
      name: 'getDeviceList'
    })
    .then((res) => {
      console.log('📊 设备列表返回:', res);
      const result = res.result || {};

      if (result.code === 0 && result.data) {
        const data = result.data;
        const allDevices = data.devices || [];
        
        // ✅ 重点：只筛选在线设备（基于saveData的状态判定逻辑）
        // saveData函数会将5分钟内有数据的设备状态设为'online'
        const onlineDevices = allDevices.filter(device => 
          device.status === 'online' || device.is_online === true
        );
        
        console.log(`✅ 设备筛选结果 - 全部:${allDevices.length}, 在线:${onlineDevices.length}`);

        // 为每个设备添加显示名称
        const devicesWithDisplayName = onlineDevices.map(device => ({
          ...device,
          device_name: device.device_name || device.device_id,
          display_name: device.device_id
        }));

        // ✅ 问题1修复：确保totalDataCount从设备数据中获取
        // 从每个设备的数据量累加计算总数据量
        const totalDataFromDevices = allDevices.reduce((sum, d) => sum + (d.data_count || 0), 0);
        
        this.setData({
          devices: devicesWithDisplayName,
          onlineCount: onlineDevices.length,
          offlineCount: allDevices.length - onlineDevices.length,
          totalDataCount: totalDataFromDevices,  // ✅ 使用实际数据量
          selectedDeviceIndex: 0, // 默认选择第一个
          isLoading: false
        });

        console.log(`📊 总数据量计算: ${totalDataFromDevices} 条`);

        // 如果有在线设备，加载第一个设备的数据
        if (onlineDevices.length > 0) {
          console.log(`🔍 加载第一个在线设备: ${onlineDevices[0].device_id}`);
          this.loadDeviceSensorData(onlineDevices[0].device_id);
        } else {
          this.setData({ isLoading: false });
          wx.showToast({
            title: '当前无在线设备',
            icon: 'none'
          });
        }
      } else {
        console.log('⚠️ getDeviceList返回异常，使用回退方案');
        this.loadDeviceDataFallback();
      }
    })
    .catch((err) => {
      console.error('❌ 获取设备列表失败:', err);
      this.loadDeviceDataFallback();
    });
  },

  // 回退方案
  loadDeviceDataFallback: function() {
    console.log('📡 使用回退方案加载设备数据');
    
    wx.cloud.callFunction({
      name: 'getLatestData',
      data: { hours: 24, limit_per_device: 10 }
    })
    .then((res) => {
      const result = res.result || {};
      if (result.code === 0) {
        const data = result.data || {};
        const devices = data.devices || [];
        
        // 筛选在线设备
        const onlineDevices = devices.filter(d => d.status === 'online');
        const devicesWithDisplayName = onlineDevices.map(device => ({
          ...device,
          device_name: device.device_name || device.device_id,
          display_name: device.device_id
        }));

        // 从设备列表计算总数据量
        const totalDataFromDevices = devices.reduce((sum, d) => sum + (d.data_count || 0), 0);

        this.setData({
          devices: devicesWithDisplayName,
          onlineCount: onlineDevices.length,
          offlineCount: devices.length - onlineDevices.length,
          totalDataCount: totalDataFromDevices,  // ✅ 使用实际数据量
          selectedDeviceIndex: 0,
          isLoading: false
        });

        if (onlineDevices.length > 0) {
          this.loadDeviceSensorData(onlineDevices[0].device_id);
        }
      }
    })
    .catch((err) => {
      console.error('❌ 回退方案失败:', err);
      this.setData({ isLoading: false });
    });
  },

  // 2. 设备切换
  onDeviceChange: function (e) {
    const index = e.detail.value;
    const deviceId = this.data.devices[index]?.device_id;
    
    if (deviceId) {
      console.log(`🔄 切换设备到: ${deviceId}`);
      this.setData({ 
        selectedDeviceIndex: index,
        latestData: {},
        latestHcho: 0,
        latestTemp: 0,
        latestHumidity: 0,
        latestTVOC: 0,
        latestCO2: 0,
        latestTime: '加载中...',
        chartData: []
      });
      this.loadDeviceSensorData(deviceId);
    }
  },

  // 3. 加载设备传感器数据
  loadDeviceSensorData: function (deviceId) {
    // 如果已经在加载中，跳过本次刷新
    if (this.data.isLoading) {
      console.log('⏳ 正在加载中，跳过本次刷新');
      return;
    }
    
    if (!deviceId) return;
    
    console.log(`📡 加载设备传感器数据: ${deviceId}`);
    this.setData({ isLoading: true });
    
    // ✅ 第一步：获取设备的最新数据
    wx.cloud.callFunction({
      name: 'getLatestData',
      data: { 
        device_ids: [deviceId],  // 使用 device_ids 参数
        hours: 5,  // 过去5小时
        limit_per_device: 1
      }
    })
    .then((res) => {
      console.log('📊 最新数据返回（完整）:', res);
      const result = res.result || {};
      
      if (result.code === 0) {
        const data = result.data || {};
        const devices = data.devices || [];
        
        console.log('🔍 解析设备列表:', devices);
        console.log('🔍 设备列表数量:', devices.length);
        
        if (devices.length > 0) {
          const device = devices[0];
          console.log('🔍 找到设备对象:', device);
          
          // ✅ 核心修复：正确提取最新数据
          let latestData = {};
          
          // 先打印设备结构，了解字段
          console.log('🔍 设备字段列表:', Object.keys(device));
          console.log('🔍 设备.latest_data:', device.latest_data);
          
          // 优先从 latest_data 字段获取
          if (device.latest_data && typeof device.latest_data === 'object') {
            latestData = device.latest_data;
            console.log('✅ 从 latest_data 获取数据:', latestData);
          } 
          // 如果 latest_data 不存在，尝试从 device 自身获取
          else if (device.hcho !== undefined) {
            latestData = device;
            console.log('✅ 从 device 对象直接获取数据:', latestData);
          }
          // 从 chart_data 中获取
          else if (data.chart_data && data.chart_data.length > 0) {
            latestData = data.chart_data[0];
            console.log('✅ 从 chart_data 第一条获取数据:', latestData);
          }
          
          console.log('🔍 最终解析的 latestData:', latestData);
          
          // ✅ 修复：使用正确的字段名
          const hcho = this.parseSensorValue(latestData.hcho, 4);
          const temperature = this.parseSensorValue(latestData.temperature, 1);
          const humidity = this.parseSensorValue(latestData.humidity, 1);
          const tvoc = this.parseSensorValue(latestData.tvoc, 4);
          const co2 = this.parseSensorValue(latestData.co2, 0);
          
          // 格式化时间
          let displayTime = '暂无';
          if (latestData.server_time || latestData.create_time || latestData.time) {
            const timeStr = latestData.server_time || latestData.create_time || latestData.time;
            try {
              const date = new Date(timeStr);
              displayTime = date.toLocaleString('zh-CN', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
              });
            } catch (e) {
              console.error('时间格式化失败:', e);
              displayTime = timeStr;
            }
          }
          
          console.log(`✅ 解析完成 - 数值: HCHO=${hcho}, 温度=${temperature}, 湿度=${humidity}`);
          console.log(`✅ 解析完成 - 时间: ${displayTime}`);
          
          this.setData({
            latestData: latestData,
            latestHcho: hcho,
            latestTemp: temperature,
            latestHumidity: humidity,
            latestTVOC: tvoc,
            latestCO2: co2,
            latestTime: displayTime,
            isLoading: false
          });
          
          // 第二步：加载图表数据
          this.loadChartData(deviceId);
        } else {
          console.log('❌ 未找到设备数据');
          this.setNoDataState();
          this.setData({ isLoading: false });
        }
      } else {
        console.log('❌ 云函数返回错误');
        this.setNoDataState();
        this.setData({ isLoading: false });
      }
    })
    .catch((err) => {
      console.error('❌ 获取最新数据失败:', err);
      this.setNoDataState();
      this.setData({ isLoading: false });
    });
  },

  // 解析传感器数值
  parseSensorValue: function(value, decimals) {
    console.log(`🔢 解析数值: ${value}, 类型: ${typeof value}, 目标小数位: ${decimals}`);
    
    if (value === null || value === undefined || value === '') {
      console.log(`⚠️ 数值为空，返回默认值0`);
      return 0;
    }
    
    const num = parseFloat(value);
    console.log(`🔢 解析结果: ${num}, 是否为NaN: ${isNaN(num)}`);
    
    if (isNaN(num)) {
      console.log(`⚠️ 解析失败，返回默认值0`);
      return 0;
    }
    
    const result = Number(num.toFixed(decimals));
    console.log(`✅ 解析成功: ${result}`);
    return result;
  },

  // 设置无数据状态
  setNoDataState: function() {
    this.setData({
      latestData: {},
      latestHcho: 0,
      latestTemp: 0,
      latestHumidity: 0,
      latestTVOC: 0,
      latestCO2: 0,
      latestTime: '暂无数据',
      chartData: []
    });
    this.renderEmptyChart();
  },

  // 4. 加载图表数据（获取过去5小时每小时的平均值）
  loadChartData: function(deviceId) {
    console.log(`📈 加载图表数据: ${deviceId}`);
    
    // ✅ 修改：获取更多数据（24小时），以便计算最近5小时的平均值
    wx.cloud.callFunction({
      name: 'getLatestData',
      data: { 
        device_ids: [deviceId],
        hours: 24,  // ✅ 修改：获取24小时数据，确保有足够数据计算最近5小时平均值
        limit_per_device: 200  // ✅ 修改：增加数据量，确保每个小时都有足够数据
      }
    })
    .then((res) => {
      console.log('📊 图表数据返回:', res);
      const result = res.result || {};
      
      if (result.code === 0) {
        const data = result.data || {};
        const chartData = data.chart_data || [];
        
        console.log(`🔍 获取到图表数据 ${chartData.length} 条`);
        
        if (chartData.length > 0) {
          // 计算每小时的平均值
          const hourlyAverages = this.calculateHourlyAverages(chartData);
          console.log(`📈 计算得到每小时平均值:`, hourlyAverages);
          
          this.setData({ chartData: hourlyAverages });
          this.renderChart(hourlyAverages);
        } else {
          console.log('⚠️ 图表数据为空');
          this.renderEmptyChart();
        }
      } else {
        console.log('❌ 获取图表数据失败');
        this.renderEmptyChart();
      }
    })
    .catch((err) => {
      console.error('❌ 获取图表数据失败:', err);
      this.renderEmptyChart();
    });
  },

  // ✅ 核心修改：计算每小时的平均值（显示北京时间）
  calculateHourlyAverages: function(data) {
    if (!data || data.length === 0) return [];
    
    console.log(`📈 计算平均值，数据量: ${data.length}`);
    
    // ✅ 修改：将UTC时间转换为北京时间
    const hourlyGroups = {};
    
    data.forEach(item => {
      if (item.server_time) {
        const timeStr = item.server_time;
        try {
          const date = new Date(timeStr);
          // UTC时间转换为北京时间：+8小时
          const beijingHour = (date.getUTCHours() + 8) % 24;
          
          if (!hourlyGroups[beijingHour]) {
            hourlyGroups[beijingHour] = { sum: 0, count: 0 };
          }
          
          const hchoValue = parseFloat(item.hcho) || 0;
          hourlyGroups[beijingHour].sum += hchoValue;
          hourlyGroups[beijingHour].count += 1;
          
          // 调试信息
          if (data.indexOf(item) === 0) {
            console.log(`🔍 示例数据: UTC ${date.getUTCHours()}:00 → 北京时间 ${beijingHour}:00`);
          }
        } catch (e) {
          console.error('时间解析错误:', e);
        }
      } else if (item.create_time) {
        // 如果没有 server_time，尝试使用 create_time
        const timeStr = item.create_time;
        try {
          const date = new Date(timeStr);
          const beijingHour = (date.getUTCHours() + 8) % 24; // ✅ 统一转换为北京时间
          console.log(`⚠️ 使用 create_time: ${timeStr}, 北京时间: ${beijingHour}:00`);
          
          if (!hourlyGroups[beijingHour]) {
            hourlyGroups[beijingHour] = { sum: 0, count: 0 };
          }
          
          const hchoValue = parseFloat(item.hcho) || 0;
          hourlyGroups[beijingHour].sum += hchoValue;
          hourlyGroups[beijingHour].count += 1;
        } catch (e) {
          console.error('时间解析错误:', e);
        }
      }
    });
    
    console.log(`📊 分组结果（按北京时间）:`, Object.keys(hourlyGroups).map(h => `${h}:00`));
    
    // 计算平均值
    const allHourlyAverages = [];
    for (const [hour, stats] of Object.entries(hourlyGroups)) {
      if (stats.count > 0) {
        allHourlyAverages.push({
          hour: parseInt(hour),
          hcho: Number((stats.sum / stats.count).toFixed(4)),
          count: stats.count
        });
      }
    }
    
    // ✅ 修改：获取当前北京时间
    const now = new Date();
    const beijingHour = (now.getUTCHours() + 8) % 24; // UTC转北京时间
    
    // ✅ 修改：计算最近5个北京时间范围
    const recentBeijingHours = [];
    for (let i = 4; i >= 0; i--) {
      let targetHour = beijingHour - i;
      if (targetHour < 0) targetHour += 24; // 处理跨天
      recentBeijingHours.push(targetHour);
    }
    
    console.log(`📈 当前北京时间: ${beijingHour}:00 (UTC ${now.getUTCHours()}:00)`);
    console.log(`📈 最近5个北京时间范围:`, recentBeijingHours.map(h => `${h}:00`));
    console.log(`📈 可用的北京时间数据:`, allHourlyAverages.map(item => `${item.hour}:00`));
    
    // ✅ 修改：只保留最近5个北京时间的数据
    const filteredAverages = allHourlyAverages.filter(item => 
      recentBeijingHours.includes(item.hour)
    );
    
    // ✅ 修改：确保按照时间顺序排序（从最早到最晚）
    filteredAverages.sort((a, b) => a.hour - b.hour);
    
    // ✅ 修改：格式化小时显示（北京时间）
    const result = filteredAverages.map(item => ({
      hour: `${item.hour}:00`,
      hcho: item.hcho
    }));
    
    console.log(`📈 计算结果: ${result.length} 小时平均值`, result);
    
    // ✅ 修改：如果数据不足5小时，补充0值
    if (result.length < 5) {
      console.log(`⚠️ 数据不足5小时，当前只有${result.length}小时数据`);
      
      // 找出缺少的小时
      const missingHours = recentBeijingHours.filter(beijingHour => 
        !filteredAverages.some(item => item.hour === beijingHour)
      );
      
      console.log(`🔍 缺少的北京时间小时:`, missingHours.map(h => `${h}:00`));
      
      // 补充缺失的小时数据（值为0）
      missingHours.forEach(beijingHour => {
        result.push({
          hour: `${beijingHour}:00`,
          hcho: 0
        });
      });
      
      // 重新排序
      result.sort((a, b) => {
        const hourA = parseInt(a.hour);
        const hourB = parseInt(b.hour);
        return hourA - hourB;
      });
      
      console.log(`📈 补充后结果: ${result.length} 小时平均值`, result);
    }
    
    return result;
  },

  // 绘制空图表
  renderEmptyChart: function () {
    const { ctx, chartWidth, chartHeight } = this.data;
    if (!ctx) {
      console.log('❌ Canvas上下文未初始化，无法绘制');
      return;
    }

    ctx.clearRect(0, 0, chartWidth, chartHeight);
    
    // 绘制坐标轴
    ctx.beginPath();
    ctx.moveTo(50, 30);
    ctx.lineTo(50, chartHeight - 50);
    ctx.lineTo(chartWidth - 20, chartHeight - 50);
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 1;
    ctx.stroke();
    
    // 绘制提示文字
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#999';
    ctx.textAlign = 'center';
    ctx.fillText('暂无数据，点击"查询数据"加载', chartWidth / 2, chartHeight / 2);
    
    console.log('✅ 空图表绘制完成');
  },

  // ✅ 修改：绘制折线图
  renderChart: function (hourlyAverages) {
    console.log('🎨 开始绘制图表，数据点:', hourlyAverages.length);
    const { ctx, chartWidth, chartHeight } = this.data;
    
    if (!ctx) {
      console.log('❌ Canvas上下文未初始化');
      return;
    }
    
    if (hourlyAverages.length === 0) {
      this.renderEmptyChart();
      return;
    }
    
    // 定义图表区域的内边距
    const paddingLeft = 60;    // ✅ 增加左边距，为Y轴标签留空间
    const paddingRight = 20;
    const paddingTop = 30;
    const paddingBottom = 60;  // ✅ 增加下边距，为X轴标签留空间
    const plotWidth = chartWidth - paddingLeft - paddingRight;
    const plotHeight = chartHeight - paddingTop - paddingBottom;
    
    // 清空画布
    ctx.clearRect(0, 0, chartWidth, chartHeight);
    
    // 绘制坐标轴
    ctx.beginPath();
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, paddingTop + plotHeight);
    ctx.lineTo(paddingLeft + plotWidth, paddingTop + plotHeight);
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 1;
    ctx.stroke();
    
    // ✅ 问题2修复：设置固定的Y轴刻度 (0.02, 0.04, 0.06, 0.08, 0.1)
    const fixedYTicks = [0.02, 0.04, 0.06, 0.08, 0.1];
    
    // 计算数据的实际范围（用于Y轴映射）
    const hchoValues = hourlyAverages.map(item => item.hcho);
    const maxHcho = Math.max(...hchoValues, 0.1);
    const minHcho = 0;  // 固定从0开始
    
    console.log(`📈 图表Y轴范围: ${minHcho.toFixed(4)} ~ ${maxHcho.toFixed(4)}`);
    console.log(`📈 固定Y轴刻度: ${fixedYTicks.join(', ')}`);
    
    // 绘制Y轴刻度和标签
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#666';
    ctx.textAlign = 'right';
    
    fixedYTicks.forEach((tickValue, index) => {
      // 计算Y坐标位置（基于固定刻度值映射到0-0.1范围）
      const y = paddingTop + plotHeight - (tickValue / 0.1) * plotHeight;
      
      // 刻度线
      ctx.beginPath();
      ctx.moveTo(paddingLeft - 5, y);
      ctx.lineTo(paddingLeft, y);
      ctx.strokeStyle = '#ccc';
      ctx.stroke();
      
      // 标签
      ctx.fillText(tickValue.toFixed(2), paddingLeft - 8, y + 4);
    });
    
    // 绘制X轴（小时标签）
    const dataCount = hourlyAverages.length;
    const xStep = dataCount > 1 ? plotWidth / (dataCount - 1) : 0;
    
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    
    hourlyAverages.forEach((item, index) => {
      const x = paddingLeft + index * xStep;
      const y = paddingTop + plotHeight;
      
      // ✅ 问题2修复：刻度线向下移动，避免重叠
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 8);  // 加长刻度线
      ctx.strokeStyle = '#ccc';
      ctx.stroke();
      
      // 小时标签
      ctx.fillText(item.hour, x, y + 12);  // ✅ 标签位置下移
    });
    
    // 绘制折线
    ctx.beginPath();
    hourlyAverages.forEach((item, index) => {
      const x = paddingLeft + index * xStep;
      // 使用固定刻度范围0-0.1进行Y坐标计算
      const y = paddingTop + plotHeight - (item.hcho / 0.1) * plotHeight;
      
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    
    ctx.strokeStyle = '#1890ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // 绘制数据点
    ctx.fillStyle = '#1890ff';
    hourlyAverages.forEach((item, index) => {
      const x = paddingLeft + index * xStep;
      const y = paddingTop + plotHeight - (item.hcho / 0.1) * plotHeight;
      
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    });
    
    // ✅ 问题3修复：添加Y轴标签（浓度 mg/m³）
    ctx.save();  // 保存当前绘图状态
    ctx.translate(5, chartHeight / 2);  // 移动到左侧中间位置
    ctx.rotate(-Math.PI / 2);  // 旋转90度
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#333';
    ctx.textAlign = 'center';
    ctx.fillText('浓度 (mg/m³)', 0, 0);
    ctx.restore();  // 恢复绘图状态
    
    // ✅ 问题3修复：添加X轴标签（时间 h）
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#333';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('时间 (h) 北京时间', chartWidth / 2, chartHeight - 30);  // ✅ 修改：添加"北京时间"标识
    
    // 绘制主标题
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#333';
    ctx.textAlign = 'center';
    ctx.fillText('甲醛浓度趋势 (mg/m³)', chartWidth / 2, 10);
    
    console.log('✅ 图表渲染完成（已优化）');
  },

  // ✅ 修改：刷新数据函数
  refreshData: function () {
    console.log('🔄 手动刷新数据');
    this.loadDeviceData();
  },

  // ✅ 新增：手动刷新函数
  manualRefresh: function() {
    console.log('🔄 手动刷新触发');
    this.refreshData();
    
    // 显示提示
    wx.showToast({
      title: '正在刷新',
      icon: 'loading',
      duration: 1000
    });
  },

  // 跳转到查询页面
  goToQueryPage: function () {
    console.log('🔍 跳转到查询页面');
    wx.navigateTo({
      url: '/pages/query/query'
    });
  }
});