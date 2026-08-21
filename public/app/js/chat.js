       // 配置信息
        const API_BASE = 'https://api.clearcraft.cn/ai';
        const SECRET_TOKEN = 'Z3qEO]7xLSijTK9mACB2lve5}hgR1J7PcMs81Y@k204?6D/z9r=o_8Qa0^+5.f6H';
        const AUTO_REFRESH_INTERVAL = 30000; // 30秒自动刷新
        
        // DOM元素
        const clearBtn = document.getElementById('clearBtn');
        const sendBtn = document.getElementById('sendBtn');
        const messageInput = document.getElementById('messageInput');
        const messagesContainer = document.getElementById('messagesContainer');
        const statusArea = document.getElementById('statusArea');
        
        // 当前选中的对话
        let currentConversation = null;
        let autoRefreshTimer = null;
        let isWaitingResponse = false; // API响应等待状态
        let shouldRestoreScroll = false;
        
        // Markdown解析器
        const mdParser = new (class {
            constructor() {
                this.rules = {
                    heading: /^(#{1,6})\s+(.+)$/gm,
                    bold: /\*\*(.*?)\*\*/g,
                    italic: /\*(.*?)\*/g,
                    link: /$$(.*?)$$$(.*?)$/g, // 修复链接正则
                    code: /`(.*?)`/g,
                    codeBlock: /```([\s\S]*?)```/g,
                    lineBreak: /\n/g
                };
            }

            parse(text) {
                // 替换标题
                text = text.replace(this.rules.heading, (match, level, content) => {
                    const hLevel = level.length;
                    return `<h${hLevel}>${content}</h${hLevel}>`;
                });

                // 替换加粗
                text = text.replace(this.rules.bold, '<strong>$1</strong>');
                
                // 替换斜体
                text = text.replace(this.rules.italic, '<em>$1</em>');
                
                // 替换链接 - 使用正确的捕获组
                text = text.replace(this.rules.link, (match, text, url) => {
                    return `<a href="${url}" target="_blank">${text}</a>`;
                });
                
                // 替换行内代码
                text = text.replace(this.rules.code, '<code>$1</code>');
                
                // 替换代码块
                text = text.replace(this.rules.codeBlock, (match, content) => {
                    return `<pre><code>${this.escapeHtml(content)}</code></pre>`;
                });
                
                // 替换换行符
                text = text.replace(this.rules.lineBreak, '<br>');
                
                return text;
            }

            escapeHtml(unsafe) {
                return unsafe
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;")
                    .replace(/'/g, "&#039;");
            }
        })();

        // 显示状态消息
        function showStatus(message, type) {
            statusArea.innerHTML = `<div class="status status-${type}">${message}</div>`;
            
            if (type !== 'loading') {
                setTimeout(() => {
                    statusArea.innerHTML = '';
                }, 5000);
            }
        }
        
        // 生成API请求的签名
        function generateSignature() {
            const ts = Date.now();
            const md5 = CryptoJS.MD5(SECRET_TOKEN + ts).toString();
            return { ts, md5 };
        }
        
        // 安全请求函数
        async function safeFetch(url, options = {}) {
            try {
                const response = await fetch(url, {
                    ...options,
                    headers: {
                        ...(options.headers || {}),
                        'Content-Type': 'application/json'
                    },
                    credentials: 'include'
                });
                
                return response;
            } catch (error) {
                console.error('Fetch error:', error);
                throw error;
            }
        }
        
        // 清除所有对话
        async function clearConversations() {
            showStatus('<span class="loading"></span> 正在清除对话...', 'loading');
            
            try {
                const { ts, md5 } = generateSignature();
                const response = await safeFetch(`${API_BASE}/clear`, {
                    method: 'POST',
                    body: JSON.stringify({ md5, ts })
                });
                
                if (response.ok) {
                    showStatus('<i class="fas fa-check-circle"></i> 对话已成功清除', 'success');
                    // 清空当前对话显示
                    messagesContainer.innerHTML = '';
                    currentConversation = null;
                    
                    // 添加欢迎消息
                    addMessageToUI('ai', '您好！我是小雾~ 是ClearCraft向导哦。您可以向我提问任何问题，我会尽力为您提供帮助哒~!', Math.floor(Date.now() / 1000));
                } else {
                    const error = await response.text();
                    showStatus(`<i class="fas fa-exclamation-triangle"></i> 清除失败: ${error}`, 'error');
                }
            } catch (error) {
                showStatus(`<i class="fas fa-exclamation-triangle"></i> 请求失败: ${error.message}`, 'error');
            }
        }
        
        // 加载当前对话
        async function loadCurrentConversation() {
            if (shouldRestoreScroll) saveScrollPosition();
            
            // 如果正在等待响应，跳过刷新
            if (isWaitingResponse) return;
            
            try {
                const { ts, md5 } = generateSignature();
                const response = await safeFetch(`${API_BASE}/list`, {
                    method: 'POST',
                    body: JSON.stringify({ md5, ts })
                });
                
                if (response.ok) {
                    const responseData = await response.json();
                    let conversations = [];
                    
                    // 适配不同的数据结构
                    if (Array.isArray(responseData)) {
                        conversations = responseData;
                    } else if (responseData?.conversationId) {
                        conversations = [responseData];
                    } else if (responseData?.conversations) {
                        conversations = responseData.conversations;
                    } else if (responseData?.data) {
                        conversations = responseData.data;
                    }
                    
                    // 确保conversations是数组
                    if (!Array.isArray(conversations)) {
                        conversations = [];
                    }
                    
                    if (conversations.length > 0) {
                        // 只取第一个对话（唯一对话）
                        currentConversation = conversations[0];
                        showConversationDetail(currentConversation);
                    } else {
                        // 没有对话时显示欢迎消息
                        if (messagesContainer.children.length === 0) {
                            addMessageToUI('ai', '您好！我是小雾~ 是ClearCraft向导哦。您可以向我提问任何问题，我会尽力为您提供帮助哒~!', Math.floor(Date.now() / 1000));
                        }
                    }
                }
            } catch (error) {
                console.error('加载对话失败:', error);
            }
            
            if (shouldRestoreScroll) {
                restoreScrollPosition();
                shouldRestoreScroll = false;
            }
        }
        
        // 显示对话详情
        function showConversationDetail(conversation) {
            currentConversation = conversation;
            messagesContainer.innerHTML = '';
            
            if (conversation?.messages && Array.isArray(conversation.messages)) {
                const sortedMessages = [...conversation.messages].sort((a, b) => {
                    return (a.timestamp || 0) - (b.timestamp || 0);
                });
                
                sortedMessages.forEach(msg => {
                    if (msg.speaker === 'human') {
                        addMessageToUI('human', msg.content, msg.timestamp);
                    } else if (msg.speaker === 'ai') {
                        // 显示思考过程
                        if (msg.thinking) {
                            addMessageToUI('ai', msg.thinking, msg.timestamp, true);
                        }
                        // 显示正式回复
                        addMessageToUI('ai', msg.content, msg.timestamp);
                    }
                });
            } else {
                addMessageToUI('ai', '系统提示：尚未发现对话记录，创建新对话中...', Math.floor(Date.now() / 1000));
            }
            
            // 滚动到底部
            setTimeout(() => {
                messagesContainer.scrollTop = messagesContainer.scrollHeight;
            }, 100);
        }
        
        // 添加消息到UI
        function addMessageToUI(sender, content, timestamp, isThink = false) {
            // 确保content不是undefined
            content = content || '';
            
            const messageDiv = document.createElement('div');
            
            if (isThink) {
                messageDiv.className = 'message message-think';
                messageDiv.innerHTML = `
                    <div class="message-think-content">${mdParser.parse(content)}</div>
                    <div class="message-timestamp">${formatDate(timestamp)}</div>
                `;
            } else {
                messageDiv.className = `message message-${sender === 'human' ? 'user' : 'ai'}`;
                
                const header = sender === 'human' ? 
                    '<i class="fas fa-user"></i> 您' : 
                    '<i class="fas fa-robot"></i> AI助手';
                
                messageDiv.innerHTML = `
                    <div class="message-header">${header}</div>
                    <div class="message-content">${mdParser.parse(content)}</div>
                    <div class="message-timestamp">${formatDate(timestamp)}</div>
                `;
            }
            
            messagesContainer.appendChild(messageDiv);
        }
        
        // 格式化日期
        function formatDate(timestamp) {
            if (!timestamp) return '刚刚';
            
            try {
                // 时间戳可能是秒或毫秒
                const date = new Date(timestamp > 1000000000000 ? timestamp : timestamp * 1000);
                const now = new Date();
                
                // 如果是今天
                if (date.toDateString() === now.toDateString()) {
                    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                }
                
                // 如果是昨天
                const yesterday = new Date(now);
                yesterday.setDate(yesterday.getDate() - 1);
                if (date.toDateString() === yesterday.toDateString()) {
                    return `昨天 ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
                }
                
                // 其他情况
                return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            } catch (e) {
                return '未知时间';
            }
        }
        
        // 发送新消息
        async function sendMessage() {
            const message = messageInput.value.trim();
            if (!message) return;
            
            // 标记为等待响应状态
            isWaitingResponse = true;
            
            // 添加到UI
            addMessageToUI('human', message, Math.floor(Date.now() / 1000));
            messageInput.value = '';
            messageInput.focus();
            
            // 显示AI正在输入
            const thinkingDiv = document.createElement('div');
            thinkingDiv.className = 'message message-ai';
            thinkingDiv.innerHTML = `
                <div class="message-header"><i class="fas fa-robot"></i> AI助手</div>
                <div class="message-content"><i class="fas fa-spinner fa-spin"></i> 正在思考中...</div>
            `;
            messagesContainer.appendChild(thinkingDiv);
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
            
            try {
                const { ts, md5 } = generateSignature();
                const response = await safeFetch(`${API_BASE}/chat`, {
                    method: 'POST',
                    body: JSON.stringify({ 
                        md5, 
                        ts,
                        prompt: message
                    })
                });
                
                // 移除"正在思考"消息
                thinkingDiv.remove();
                
                if (response.ok) {
                    const text = await response.text();
                    addMessageToUI('ai', text, Math.floor(Date.now() / 1000));
                    
                    // 手动触发刷新（而不是等待自动刷新）
                    loadCurrentConversation();
                } else {
                    const error = await response.text();
                    addMessageToUI('ai', `请求失败: ${error}`, Math.floor(Date.now() / 1000));
                }
            } catch (error) {
                thinkingDiv.remove();
                addMessageToUI('ai', `请求失败: ${error.message}`, Math.floor(Date.now() / 1000));
            } finally {
                // 结束等待响应状态
                isWaitingResponse = false;
            }
        }
        
        // 启动自动刷新
        function startAutoRefresh() {
            if (autoRefreshTimer) clearInterval(autoRefreshTimer);
            autoRefreshTimer = setInterval(() => {
                loadCurrentConversation();
            }, AUTO_REFRESH_INTERVAL);
        }
        
        // 保存滚动位置
        function saveScrollPosition() {
            sessionStorage.setItem('messagesScrollPos', messagesContainer.scrollTop);
        }

        // 恢复滚动位置
        function restoreScrollPosition() {
            const savedPos = sessionStorage.getItem('messagesScrollPos');
            if (savedPos) {
                // 等待DOM更新完成后恢复位置
                setTimeout(() => {
                    try {
                        messagesContainer.scrollTop = parseInt(savedPos);
                        sessionStorage.removeItem('messagesScrollPos');
                    } catch (e) {
                        console.warn('恢复滚动位置失败:', e);
                    }
                }, 200);
            }
        }

        // 在消息容器添加滚动监听
        messagesContainer.addEventListener('scroll', () => {
            if (messagesContainer.scrollTop < messagesContainer.scrollHeight - 800) {
                shouldRestoreScroll = true;
                saveScrollPosition();
            }
        });
        
        // 事件监听
        clearBtn.addEventListener('click', clearConversations);
        sendBtn.addEventListener('click', sendMessage);
        messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') sendMessage();
        });
        
        // 页面加载时初始化
        document.addEventListener('DOMContentLoaded', () => {
            // 加载当前对话
            loadCurrentConversation();
            
            // 启动自动刷新
            startAutoRefresh();
        });