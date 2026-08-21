
    async function waitForSkinViewer() {
        while (!window.SkinViewer) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        return window.SkinViewer;
    }

    // 主初始化函数
    async function init() {
        const container = document.querySelector(".skinviewer-container");
        
        // 等待 SkinViewer 可用
        await waitForSkinViewer();
        
        // 现在可以安全地创建 SkinViewer 实例
        const skinViewer = new SkinViewer({ container });

        const customSkin = new Image();
        customSkin.onload = () => {
            skinViewer.setSkin(customSkin);
        }
        customSkin.src = './daidr.png';

        // 左右滑动事件
        {
            let startX = 0;
            let startY = 0;
            let defX = 0;
            let defY = 0;
            let pointDown = false;
            
            container.addEventListener('pointerdown', (e) => {
                const { clientX, clientY } = e;
                startX = clientX;
                startY = clientY;
                const [a, b] = skinViewer.getMainRotate();
                defX = a;
                defY = b;
                pointDown = true;
            });

            container.addEventListener('pointermove', (e) => {
                if (!pointDown) return;
                const { clientX, clientY } = e;
                const deltaX = clientX - startX;
                const deltaY = clientY - startY;
                skinViewer.setMainRotate(defX - deltaY, defY + deltaX, 0);
            });

            container.addEventListener('pointerup', (e) => {
                pointDown = false;
                skinViewer.resetMainRotate();
            });
        }
    }
function initSkin() {
        init().catch(error => {
        console.error('Initialization failed:', error);
    });
}
