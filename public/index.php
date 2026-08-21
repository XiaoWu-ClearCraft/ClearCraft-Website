<?php
/*
此站点的任何前端UI请查看strong内的UI文件夹
此框架不会帮你编写好前端，所以你可以自己编写前端并使用
UI部分有一些HTML是ClearCraft的官网源码
你可以更改API查询部分给自己使用，但是请务必保留版权声明
谢谢配合
*/
namespace CCraft\Website\Main;

use CCraft\Website\API\API;
use CCraft\Website\Config\Database\DatabaseConnector;
use CCraft\Website\Plugin\PluginManager;
use CCraft\Website\UI\FrontRouter;
use CCraft\Website\Utils\CustomLogger;
use function in_array;
ini_set("display_errors", "Off");
ini_set("error_reporting",E_ALL);

use CCraft\Website\GlobalErrorCatcher\GlobalErrorCatcher;
use CCraft\Website\Config\ConfigLoader;

class Main {
    private static $instance = null;
    public $RootDir;
    public $Config;
    public $path;
    public $Database;
    public $WebSiteFrameINFO;
    public $Storage_data;
    public $app_data;
    public $log_data;
    public $plugins_data;
    public $ConfigFile;
    public $logData;
    public static function getInstance() {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public function main() {
        $RootDir = __DIR__ . "/../";
        require "$RootDir/vendor/autoload.php";
        $this->RootDir = $RootDir;
        $this->requireAllPHPFiles("$RootDir/app");

        $this->init();
        $Config = $this->Config;

        new API();
        $ui = new FrontRouter();
        $ui->dispatch();
    }
    private function init() {
        $this->WebSiteFrameINFO = [
            "Name" => "ClearCraft",
            "Type" => "Beta",
            "Version" => "1.0.0.25122",
            "Fabricator" => "霁雾_ClearCraft"
        ];
        
        $requestUri = $_SERVER['REQUEST_URI'];
        $parsedUri = parse_url($requestUri);
        $path = $parsedUri['path'];
        $path = trim($path, '/');
    
        $this->path = $path;
        $this->app_data = "$this->RootDir/app/";
        $this->Storage_data = "$this->RootDir/storage/";
        $this->plugins_data = "$this->RootDir/plugins/";
        $this->log_data = "$this->RootDir/logs/error/";
        $this->ConfigFile = "$this->RootDir/config.yml";
        $this->logData= "$this->RootDir/logs/";
    
        $ConfigLoader = ConfigLoader::getInstance();
        $Config = $ConfigLoader->getConfig($this->RootDir);
        $this->Config = $Config;
    
        // 初始化自定义日志系统（必须在其他初始化之前）
        $this->initializeCustomLogger($Config);
    
        // 设置CORS头
        self::setCORSHeaders($Config);
    
        $ErrorCatcher = new GlobalErrorCatcher;
        set_exception_handler(function($exception) use ($ErrorCatcher, $Config) {
            $ErrorCatcher->ErrorCatcher($Config, $exception);
        });
        
        try {
            $DatabaseConnector = DatabaseConnector::getInstance();
            $DatabaseConnector->DatabaseConnector($Config);
        } catch (\Throwable $e) {
            CustomLogger::error("数据库初始化失败(已忽略): " . $e->getMessage());
        }
        
        PluginManager::loadAll();
    }
    
    /**
     * 初始化自定义日志系统
     */
    private function initializeCustomLogger($config) {

        // 初始化日志系统
        CustomLogger::getInstance();
        
        // 测试日志系统
        CustomLogger::info("[新的访问请求]");
        CustomLogger::info("请求路径: " . $this->path);
        CustomLogger::info("客户端IP: " . $this->getUserIP());
    }
    private static function setCORSHeaders($config = null) {
        static $headersSet = false;

        if ($headersSet) return;

        $allowedOrigins = $config['CORSAllowedOrigins'] ?? [
            'https://www.clearcraft.cn',
            'https://clearcraft.cn',
        ];

        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    
        if (in_array($origin, $allowedOrigins)) {
            header("Access-Control-Allow-Origin: $origin");
        }

        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');

        $headersSet = true;
    }
    private static function requireAllPHPFiles($directory) {
        $files = glob("$directory/*.php");
        foreach ($files as $file) {
            require_once $file;
        }

        $subdirs = glob("$directory/*", GLOB_ONLYDIR);
        foreach ($subdirs as $subdir) {
            if (!str_contains($subdir,"api"))
                self::requireAllPHPFiles($subdir);
        }
    }

    public function getUserIP(){
        if (isset($_SERVER['HTTP_X_REAL_IP'])) {
            $user_ip = $_SERVER['HTTP_X_REAL_IP'];
        } elseif (isset($_SERVER['HTTP_X_FORWARDED_FOR'])) {
            $user_ip = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0];
        } else {
            $user_ip = $_SERVER['REMOTE_ADDR'];
        }

        return $user_ip;
    }

    public function getUserBinaryIP(){
        $ip_str = $this->getUserIP();
        return inet_pton($ip_str);
    }

    public function setDatabase($database) {
        $this->Database = $database;
    }
    public function getDatabase() {
        return $this->Database;
    }
    public function getRoot() {
        return $this->RootDir;
    }
    public function getPath() {
        return $this->path;
    }
    public function getConfig(){
        return $this->Config;
    }
    public function getWebSiteFrameINFO(){
        return $this->WebSiteFrameINFO;
    }
    public function getStorageData() {
        return $this->Storage_data;
    }
    public function getErrorLogData(){
        return $this->log_data;
    }
    public function getAppData() {
        return $this->app_data;
    }
    public function getPluginsData() {
        return $this->plugins_data;
    }
    public function getConfigFile() {
        return $this->ConfigFile;
    }
    public function getLogData() {
        return $this->logData;
    }
}

$app = Main::getInstance();
$app->main();
