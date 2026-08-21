/**
 * 验证和刷新token的工具函数（改进版）
 */
const TokenManager = {
    // API端点配置
    apiEndpoints: {
        verify: 'https://api.clearcraft.cn/auth/token/validate',
        refresh: 'https://api.clearcraft.cn/auth/token/refresh',
        login: '/login'
    },

    // 标记是否正在处理token
    isProcessing: false,
    // 标记是否需要中断当前处理
    shouldAbort: false,

    // 检查token有效性
    async checkTokenValidity() {
        // 如果已经在处理中，则等待
        if (this.isProcessing) {
            console.log('Token验证已在处理中，等待完成...');
            return new Promise((resolve) => {
                const check = () => {
                    if (!this.isProcessing) {
                        resolve(this.checkTokenValidity());
                    } else {
                        setTimeout(check, 100);
                    }
                };
                check();
            });
        }

        this.isProcessing = true;
        this.shouldAbort = false;

        try {
            // 1. 检查localStorage中是否有token
            const token = localStorage.getItem('token');
            if (!token) {
                console.log('Token不存在');
                this.safeRedirectToLogin();
                return false;
            }

            // 2. 验证token
            const result = await this.verifyToken(token);
            if (this.shouldAbort) return false;

            // 3. 如果验证返回false，表示需要处理
            if (result === false) {
                return await this.refreshToken(token);
            }

            return true;
        } finally {
            this.isProcessing = false;
        }
    },

    // 验证token
    async verifyToken(token) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);

            const response = await fetch(this.apiEndpoints.verify, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`
                },
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (this.shouldAbort) return false;

            const data = await response.json();

            if (data.status === 'success') {
                console.log('验证成功!');
                return true;
            } else if (data.status === 'warning') {
                console.log('Token即将过期，需要刷新');
                return false; // 表示需要刷新
            } else {
                console.log('验证失败，状态:', data.status);
                this.safeRedirectToLogin();
                return false;
            }
        } catch (error) {
            if (error.name === 'AbortError') {
                console.log('验证请求超时');
            } else {
                console.error('Token验证失败:', error);
            }
            
            // 网络错误不立即跳转，保留现有token
            return true; // 让应用继续运行，依赖后续请求的拦截器处理
        }
    },

    // 刷新token
    async refreshToken(oldToken) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);

            const response = await fetch(this.apiEndpoints.refresh, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${oldToken}`,
                    'Content-Type': 'application/json'
                },
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (this.shouldAbort) return false;

            const data = await response.json();

            if (data.status === 'success' && data.token) {
                // 刷新成功，保存新token
                localStorage.setItem('token', data.token);
                const username = data.data.username;
                console.log('Token刷新成功');
                return true;
            } else {
                console.log('刷新失败，状态:', data.status);
                this.safeRedirectToLogin();
                return false;
            }
        } catch (error) {
            if (error.name === 'AbortError') {
                console.log('刷新请求超时');
            } else {
                console.error('Token刷新失败:', error);
            }
            
            // 刷新失败但不删除token，让后续请求处理
            return true;
        }
    },

    // 安全跳转到登录页面（不立即删除token）
    safeRedirectToLogin() {
        if (this.shouldAbort) return;
        
        this.shouldAbort = true;
        
        // 使用setTimeout避免阻塞当前操作
        setTimeout(() => {
            // 只在最终跳转前删除token
            localStorage.removeItem('token');
            window.location.href = this.apiEndpoints.login;
        }, 0);
    },

    // 中止当前操作
    abort() {
        this.shouldAbort = true;
    },

    // 初始化检查
    async init() {
        return await this.checkTokenValidity();
    }
};

// 使用示例 - 在页面加载时检查token
document.addEventListener('DOMContentLoaded', async () => {
    const isValid = await TokenManager.checkTokenValidity();
    if (isValid) {
        console.log('Token有效，继续执行应用逻辑');
        // 这里可以执行需要认证后的逻辑
    } else {
        console.log('Token无效，已重定向到登录页面');
    }
});

// 在页面卸载时中止未完成的请求
window.addEventListener('beforeunload', () => {
    TokenManager.abort();
});


// 获取用户信息并显示
async function fetchAndDisplayUserInfo() {
    const token = localStorage.getItem('token');
    if (!token) {
        window.location.href = '/login';
        return;
    }

    try {
        const response = await fetch('https://api.clearcraft.cn/user/info', {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();

        if (data.status === 'success') {
            updateSidebarUserInfo(data.data);
            globalUserData = data.data;
        } else {
            console.error('获取用户信息失败:', data.message);
        }
    } catch (error) {
        console.error('获取用户信息时出错:', error);
    }
}

// 更新侧边栏用户信息
function updateSidebarUserInfo(userData) {
    const avatarElement = document.getElementById('avatar');
    const usernameElement = document.getElementById('username');
    const identityElement = document.getElementById('Identity');

    if (userData.username) {
        avatarElement.src = `https://api.clearcraft.cn/avatar/${userData.username}?size=32`;
    }

    if (userData.nickname) {
        usernameElement.textContent = userData.nickname;
    } else if (userData.username) {
        usernameElement.textContent = userData.username;
    }

    let identityText, identityClass;
    if (userData.permission === -1) {
        identityText = '封禁用户';
        identityClass = 'status-banned';
    } else if (userData.permission === 1 || userData.permission === 2) {
        identityText = '管理员';
        identityClass = 'status-admin';
    } else {
        identityText = '用户';
        identityClass = 'status-user';
    }

    identityElement.textContent = identityText;
    identityElement.className = identityClass;
}

// 显示用户详细信息
function displayUserProfile(userData) {
    const userInfoContainer = document.querySelector('.window-content.bulletin');
    
    // 格式化游戏时间
    const playTime = userData.TotalPlayTime || '0小时';
    // 格式化最后登录时间
    const lastLogin = userData.LastLoginTime ? new Date(userData.LastLoginTime).toLocaleString() : '从未登录';
    initializeSkinViewer(userData.skin_url);
    userInfoContainer.innerHTML = `
        <div class="user-profile-card">
            <div class="user-profile-header">
                <img src="https://api.clearcraft.cn/avatar/${userData.username}?size=80" class="user-avatar-large">
                <div class="user-basic-info">
                    <h3>${userData.nickname || userData.username}</h3>
                    <span class="user-status ${userData.permission === -1 ? 'status-banned' : 
                        (userData.permission === 1 || userData.permission === 2 ? 'status-admin' : 'status-user')}">
                        ${userData.permission === -1 ? '封禁用户' : 
                         (userData.permission === 1 || userData.permission === 2 ? '管理员' : '用户')}
                    </span>
                </div>
            </div>
            
            <div class="user-stats">
                <div class="stat-card">
                    <div class="stat-value">${userData.Balance || 0}</div>
                    <div class="stat-label">金钱</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${playTime}</div>
                    <div class="stat-label">游戏时长</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${lastLogin}</div>
                    <div class="stat-label">最后登录</div>
                </div>
            </div>
            
            <div class="user-details">
                <h5>详细信息</h5>
                <table class="table table-borderless">
                    <tr>
                        <td width="30%">用户名</td>
                        <td>${userData.username}</td>
                    </tr>
                    <tr>
                        <td>UUID</td>
                        <td>${userData.player_uuid}</td>
                    </tr>
                    <tr>
                        <td>昵称</td>
                        <td>${userData.nickname || '未设置'}</td>
                    </tr>
                    <tr>
                        <td>客户端id</td>
                        <td>${userData.client_id || '未设置'}</td>
                    </tr>
                </table>
            </div>
        </div>
    `;
}
// 页面加载完成后执行
document.addEventListener('DOMContentLoaded', fetchAndDisplayUserInfo);

function logout() {
    localStorage.removeItem('token');
    window.location.href = '/login';
}