        let globalUserData = null;
        document.addEventListener('DOMContentLoaded', function() {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const currentTheme = document.documentElement.getAttribute('data-bs-theme');
    if (currentTheme !== systemTheme) {
        toggleTheme();
    }
});

        function toggleTheme() {
            const currentTheme = document.documentElement.getAttribute('data-bs-theme');
            const newTheme = currentTheme === 'light' ? 'dark' : 'light';
            const newIcon = currentTheme === 'light' ? 'fa-regular fa-moon' : 'fa-solid fa-sun';
            document.documentElement.setAttribute('data-bs-theme', newTheme);
            document.getElementById('ThemeIcon').className = newIcon;
            const navbar = document.querySelector('.navbar');
            navbar.setAttribute('data-bs-theme', newTheme);
            const sidebar = document.querySelector('.sidebar');
            sidebar.setAttribute('data-bs-theme', newTheme);
            const container = document.querySelector('.giftcode-container');
            if (container){container.setAttribute('data-bs-theme', newTheme);}
            const details = document.querySelector('.giftcode-details');
            if (details) {details.setAttribute('data-bs-theme', newTheme);}
            if (document.getElementById('motd')) {
                const newMotd = currentTheme === 'light' ? 'motd-dark' : 'motd'; 
                document.getElementById('motd').className = newMotd;
            }
        }
        function toggleNavbar() {
            const navbar = document.getElementById('navbarNav');
            navbar.classList.toggle('show');
        }
        
    
        // 检查当前哈希并更新显示
function checkHash() {
  const hash = window.location.hash.substring(1); // 去掉#号
  
  // 显示与哈希匹配的区域
  const targetSection = document.querySelector(".content");
  if (targetSection) {
    if (hash === "server") {
     targetSection.innerHTML = `            <h1>服务器信息</h1>
                <div class="window-container" style="display: flex;flex-direction: column;">
                    <div class="window-title">
                        <h5 class="mb-0">信息</h5>
                    </div>
                    <div class="window-content server-info" style="overflow: auto;flex: 1;min-height: 0;">
                        <div id="server-status-container">
                            <p>正在获取服务器状态...</p>
                        </div>
                    </div>
                </div>
            <footer>
                <p>©ClearCraft 2024~2025 保留所有权利 <a href="https://docs.mc.clearcraft.cn">文档站</a> <a href="https://skins.clearcraft.cn">皮肤站</a> <a href="https://bbs.clearcraft.cn">论坛</a> 合作链接 <a href="https://mc.ineko.cc">RainCraft</a> <a href="https://www.jushaokeji.top">豹豹服务器</a></p>
            </footer>`;
            fetchServerStatus();
        }else
  if (hash === "giftcode") {
        const currentTheme = document.documentElement.getAttribute('data-bs-theme');
        targetSection.innerHTML = `            <h1>礼包码兑换</h1>
            
            <!-- 兑换码表单 -->
            <div class="giftcode-container">
                <form id="giftcodeForm">
                    <div class="mb-3">
                        <label for="giftcode" class="form-label">请输入礼包兑换码：</label>
                        <div class="input-group">
                            <input type="text" class="form-control" id="giftcode" name="code" placeholder="例如：WELCOME2024" required>
                            <button class="btn btn-primary" type="submit">兑换</button>
                        </div>
                    </div>
                </form>
                
                <!-- 结果显示区域 -->
                <div id="resultMessage" class="result-message"></div>
                <div id="giftDetails" class="giftcode-details" style="display: none;">
                    <h5>礼包内容详情</h5>
                    <div id="giftContent"></div>
                </div>
            </div>
            
            <footer>
                <p>©ClearCraft 2024~2025 保留所有权利 <a href="https://docs.mc.clearcraft.cn">文档站</a> <a href="https://skins.clearcraft.cn">皮肤站</a> <a href="https://bbs.clearcraft.cn">论坛</a> 合作链接 <a href="https://mc.ineko.cc">RainCraft</a> <a href="https://www.jushaokeji.top">豹豹服务器</a></p>
            </footer>`;
                const container = document.querySelector('.giftcode-container');
            if (container){container.setAttribute('data-bs-theme', currentTheme);}
                    document.getElementById('giftcodeForm').addEventListener('submit', async function(e) {
            e.preventDefault();
        
            const giftcode = document.getElementById('giftcode').value.trim();
            const resultMessage = document.getElementById('resultMessage');
            const giftDetails = document.getElementById('giftDetails');
            const giftContent = document.getElementById('giftContent');
            
            // 清除之前的结果
            resultMessage.style.display = 'none';
            giftDetails.style.display = 'none';
            showResult('正在兑换中 请等待...', true);
            if (!giftcode) {
                showResult('请输入有效的兑换码', false);
                return;
            }
            
            try {
                const token = localStorage.getItem('token');
                if (!token) {
                    showResult('请先登录后再兑换礼包', false);
                    return;
                }
                
                const response = await fetch('https://api.clearcraft.cn/giftcode/redeem', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Bearer ${token}`
                },
                body: `code=${encodeURIComponent(giftcode)}`
                });            
                const data = await response.json();
                
                if (data.status === 'success') {
                    // 兑换成功
                    let successMsg = `恭喜您成功领取${data.data.name}，获得了金钱${data.data.money}￥`;
                    if (data.data.commands && data.data.commands.length > 0) {
                        successMsg += "以及更多";
                    }
                    
                    showResult(successMsg, true);
                    
                    // 显示详细内容
                    if (data.data.commands && data.data.commands.length > 0) {
                        giftContent.innerHTML = `
                            <p><strong>金钱:</strong> ${data.data.money}￥</p>
                            <p><strong>执行的其它命令:</strong></p>
                            <ul>
                                ${data.data.commands.map(cmd => `<li>${cmd}</li>`).join('')}
                            </ul>
                        `;
                        giftDetails.style.display = 'block';
                    }
                } else {
                    // 兑换失败
                    showResult(data.message || '兑换失败，请重试', false);
                }
            } catch (error) {
                console.error('兑换码兑换失败:', error);
                showResult('网络错误，请稍后再试', false);
            }
        });
        
        // 显示结果消息
        function showResult(message, isSuccess) {
            const resultMessage = document.getElementById('resultMessage');
            resultMessage.textContent = message;
            resultMessage.className = `result-message ${isSuccess ? 'success' : 'error'}`;
            resultMessage.style.display = 'block';
        }
  }else
  if (hash === "userinfo") {
    targetSection.innerHTML = `            <h1>个人中心</h1>
            <div class="row">
                <div class="col-md-6 col-sm-12">
                    <div class="window-container" style="display: flex;flex-direction: column;">
                        <div class="window-title">
                            <h5 class="mb-0">用户信息</h5>
                        </div>
                        <div class="window-content md bulletin" style="overflow: auto;flex: 1;min-height: 0;">
                        </div>
                    </div>
                </div>
                <div class="col-md-6 col-sm-12">
                    <div class="window-container" style="display: flex;flex-direction: column;">
                        <div class="window-title">
                            <div><h5 class="mb-0">皮肤</h5>
                                <input type="checkbox" id="control_1" data-classname="d-skin-aciton-rotate-paused"
                                    onchange="changeSkinViewerClassName(event)">
                                <label for="control_1">旋转</label>
                                <input type="checkbox" id="control_2" data-classname="d-skin-aciton-skeleton-paused"
                                    onchange="changeSkinViewerClassName(event)">
                                <label for="control_2">骨骼动画</label>
                                <label for="control_3">选择动画</label>
                                <select id="control_3" onchange="changeSkeletonAnimation(event)">
                                    <option value="none">无动画 (No animation)</option>
                                    <option value="walk">走 (walk)</option>
                                    <option value="run" selected>跑 (run)</option>
                                </select></div>
                        </div>
                        <div class="window-content md update" style="overflow: auto;flex: 1;min-height: 0;">
                            <div class="skinviewer-container d-skin-aciton-rotate d-skin-aciton-run">
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <footer>
                <p>©ClearCraft 2024~2025 保留所有权利 <a href="https://docs.mc.clearcraft.cn">文档站</a> <a href="https://skins.clearcraft.cn">皮肤站</a> <a href="https://bbs.clearcraft.cn">论坛</a> 合作链接 <a href="https://mc.ineko.cc">RainCraft</a> <a href="https://www.jushaokeji.top">豹豹服务器</a></p>
            </footer>`;
function waitForUserData(callback) {
    if (globalUserData !== null) {
        callback(globalUserData);
    } else {
        setTimeout(() => waitForUserData(callback), 100); // 每100ms检查一次
    }
}
            waitForUserData(function(data) {
                    displayUserProfile(globalUserData);
                        initSkin();
            let skinViewer = document.querySelector('.skinviewer-container');
            window.changeSkinViewerClassName = function (event) {
                let className = event.target.dataset.classname.split(',');
                let state = event.target.checked;
                if (state) {
                    skinViewer.classList.add(...className);
                } else {
                    skinViewer.classList.remove(...className);
                }
            }
            window.changeSkeletonAnimation = function (event) {
                let animationName = event.target.value;
                if (animationName === 'none') {
                    skinViewer.classList.remove('d-skin-aciton-walk');
                    skinViewer.classList.remove('d-skin-aciton-run');
                } else if (animationName === 'walk') {
                    skinViewer.classList.remove('d-skin-aciton-run');
                    skinViewer.classList.add('d-skin-aciton-walk');
                } else if (animationName === 'run') {
                    skinViewer.classList.remove('d-skin-aciton-walk');
                    skinViewer.classList.add('d-skin-aciton-run');
                }
            }
  });
}else{    targetSection.innerHTML = `            <h1>欢迎来到ClearCraft控制台!</h1>
                <div class="row">
                    <div class="col-md-6 col-sm-12">
                        <div class="window-container" style="display: flex;flex-direction: column;">
                            <div class="window-title">
                                <h5 class="mb-0">公告</h5>
                            </div>
                            <div class="window-content md bulletin" style="overflow: auto;flex: 1;min-height: 0;">
                            </div>
                        </div>
                    </div>
                    <div class="col-md-6 col-sm-12">
                        <div class="window-container" style="display: flex;flex-direction: column;">
                            <div class="window-title">
                                <h5 class="mb-0">更新日志</h5>
                            </div>
                            <div class="window-content md update" style="overflow: auto;flex: 1;min-height: 0;">
                            </div>
                        </div>
                    </div>
                </div>
            <!-- 您可以在这里添加更多内容 -->
            <footer>
                <p>©ClearCraft 2024~2025 保留所有权利 <a href="https://docs.mc.clearcraft.cn">文档站</a> <a href="https://skins.clearcraft.cn">皮肤站</a> <a href="https://bbs.clearcraft.cn">论坛</a> 合作链接 <a href="https://mc.ineko.cc">RainCraft</a> <a href="https://www.jushaokeji.top">豹豹服务器</a></p>
            </footer>`;
                    const bulletinElements = document.querySelectorAll('div.bulletin');
        const apiUrl = 'https://api.clearcraft.cn/text/bulletin';
        function updateBulletinContent(htmlContent) {
            bulletinElements.forEach(element => {
            element.innerHTML = htmlContent;
        });
        }
        function fetchBulletinData() {
            fetch(apiUrl)
            .then(response => {
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        })
        .then(data => {
            if (data.value && data.value.HTML) {
                updateBulletinContent(data.value.HTML);
            } else {
                console.error('API response does not contain expected data.');
            }
        })
        .catch(error => {
            console.error('Failed to fetch bulletin data:', error);
        });
        }

const updateElements = document.querySelectorAll('div.update');
        const updateapiUrl = 'https://api.clearcraft.cn/text/update-log';
        function updateupdateContent(htmlContent) {
            updateElements.forEach(element => {
            element.innerHTML = htmlContent;
        });
        }
        function fetchupdateData() {
            fetch(updateapiUrl)
            .then(response => {
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        })
        .then(data => {
            if (data.value && data.value.HTML) {
                updateupdateContent(data.value.HTML);
            } else {
                console.error('API response does not contain expected data.');
            }
        })
        .catch(error => {
            console.error('Failed to fetch update data:', error);
        });
        }
        fetchBulletinData();
    fetchupdateData();}
}
}
        async function fetchServerStatus() {
            const container = document.getElementById('server-status-container');
            try {
                // 使用mcstatus.io的API获取服务器状态
                const response = await fetch('https://api.mcstatus.io/v2/status/java/mc.clearcraft.cn');
                const data = await response.json();
                
                if (data.online) {
                    // 服务器在线
                    const motd = data.motd ? data.motd.html : '无MOTD信息';
                    const players = data.players ? data.players : {online: 0, max: 0, list: []};
                    const version = data.version ? data.version.name_html : '未知版本';
                    
                    let html = `
                        <div class="server-status">
                            <div class="status-indicator online"></div>
                            <span>服务器在线</span>
                        </div>
                        <div class="server-header">
                            ${data.icon ? `<img src="${data.icon}" class="server-icon" alt="服务器图标">` : ''}
                            <div>
                                <h3>${data.host}</h3>
                                <p>版本: ${version}</p>
                            </div>
                        </div>
                        <div class="server-details">
                            <div>
                                <strong>玩家数量:</strong> ${players.online}/${players.max}
                            </div>
                            ${players.list && players.list.length > 0 ? `
                                <div>
                                    <strong>在线玩家:</strong>
                                    <div class="player-list">
                                        ${players.list.map(player => `
                                            <div class="player-item">
                                                <img src="https://api.clearcraft.cn/avatar/${player.name_clean}?size=20" class="player-avatar" alt="${player.name}">
                                                ${player.name_html}
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            ` : ''}
                            <div>
                                <strong>MOTD:</strong>
                                <div class="motd" id="motd">${motd}</div>
                            </div>
                        </div>
                    `;

                    container.innerHTML = html;

                    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                    if (systemTheme === 'dark') {
                        document.getElementById('motd').className = 'motd-dark';
                    }
                } else {
                    // 服务器离线
                    container.innerHTML = `
                        <div class="server-status">
                            <div class="status-indicator offline"></div>
                            <span>服务器离线</span>
                        </div>
                        <p>无法连接到服务器 mc.clearcraft.cn</p>
                    `;
                }
            } catch (error) {
                console.error('获取服务器状态时出错:', error);
                container.innerHTML = `
                    <div class="server-status">
                        <div class="status-indicator offline"></div>
                        <span>获取服务器状态时出错</span>
                    </div>
                    <p>${error.message}</p>
                `;
            }
        }
// 页面加载时检查哈希
window.addEventListener('DOMContentLoaded', checkHash);

// 哈希变化时检查
window.addEventListener('hashchange', checkHash);
        // 切换侧边栏显示/隐藏（移动端）
        function toggleSidebar() {
            document.getElementById('sidebar').classList.toggle('show');
        }
        
        // 切换侧边栏展开/折叠（桌面端）
        function toggleSidebarCollapse() {
            document.getElementById('sidebar').classList.toggle('collapsed');
        }
        
        // 在窗口大小改变时自动处理侧边栏状态
        window.addEventListener('resize', function() {
            const sidebar = document.getElementById('sidebar');
            if (window.innerWidth > 768) {
                sidebar.classList.remove('show');
            } else {
                if (!sidebar.classList.contains('collapsed')) {
                    sidebar.classList.add('show');
                }
            }
        });