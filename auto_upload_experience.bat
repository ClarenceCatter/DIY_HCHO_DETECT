@echo off
chcp 65001 > nul
title 小程序自动上传脚本 - V2.0 (最终修复版)
color 0A

REM ================== 配置区域 ==================
REM 请确保路径和 APP_ID 正确
set "PROJECT_PATH=D:\AllMyProjects\WeChatProjects\DIY_HCHO_Sensor"
set "CLIENT_PATH=D:\Program Files\Tencent\微信web开发者工具\cli.bat"
set "APP_ID=wxeccc5817253de089"
set "VERSION=1.0.3"
set "DESC=自动上传体验版"
REM ==============================================

echo ==============================================
echo 小程序自动上传脚本 - V2.0 (最终修复版)
echo 开始时间: %date% %time%
echo ==============================================
echo.

REM 步骤1：检查项目路径
if not exist "%PROJECT_PATH%" (
    echo 错误：项目路径不存在: %PROJECT_PATH%
    pause
    exit /b 1
)
echo [OK] 项目路径存在: %PROJECT_PATH%

REM 步骤2：检查配置文件
if not exist "%PROJECT_PATH%\project.config.json" (
    echo 错误：未找到 project.config.json
    pause
    exit /b 1
)
echo [OK] 找到配置文件

REM 步骤3：检查CLI工具
if not exist "%CLIENT_PATH%" (
    echo 错误：CLI工具不存在: %CLIENT_PATH%
    echo 请检查安装路径
    pause
    exit /b 1
)
echo [OK] CLI工具存在

REM 步骤4：验证CLI环境连通性
call "%CLIENT_PATH%" islogin --project "%PROJECT_PATH%" > nul 2>&1
if errorlevel 1 (
    echo [ERROR] CLI环境验证失败！
    echo 请检查：
    echo 1. 微信开发者工具是否已打开？
    echo 2. 设置 -> 安全设置 -> 服务端口是否已开启？
    echo 3. 是否已在工具内打开该小程序项目？
    pause
    exit /b 1
)
echo [OK] CLI环境验证成功

REM 步骤5：执行上传
echo.
set "UPLOAD_CMD=call "%CLIENT_PATH%" upload --project "%PROJECT_PATH%" --version "%VERSION%" --desc "%DESC% (%date%)"
echo 正在执行: %UPLOAD_CMD%
echo.
%UPLOAD_CMD%
if errorlevel 1 (
    echo [错误] 上传失败！
    pause
    exit /b 1
)
echo [成功] 上传成功！

REM 步骤6：更新配置文件版本号
echo.
REM 注意：PowerShell 命令必须在同一行，不能换行
powershell -ExecutionPolicy Bypass -Command "$jsonPath = '%PROJECT_PATH%\project.config.json'; $content = Get-Content $jsonPath -Raw; $newContent = $content -replace '\"version\"\s*:\s*\"[^\"]+\"', '\"version\": \"%VERSION%\"'; Set-Content $jsonPath -Value $newContent -Force"

if errorlevel 1 (
    echo [警告] 配置文件更新失败，但小程序已上传成功。
    echo 请手动修改 project.config.json 中的 version 为: %VERSION%
) else (
    echo [成功] 配置文件已自动更新为版本: %VERSION%
)

echo.
echo ==============================================
echo 脚本执行完成！
echo 新版本号: %VERSION%
echo ==============================================
pause