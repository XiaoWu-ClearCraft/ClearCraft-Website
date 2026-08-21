document.addEventListener('DOMContentLoaded', function() {
    const images = document.querySelectorAll('.carousel-image');
    const dots = document.querySelector('.carousel-dots');
    const prevButton = document.querySelector('.prev');
    const nextButton = document.querySelector('.next');
    let currentIndex = 0;
    const totalImages = images.length;

    // 生成点数指示器
    function createDots() {
        for (let i = 0; i < totalImages; i++) {
            const dot = document.createElement('li');
            dots.appendChild(dot);
        }
        dots.querySelector('li').classList.add('active');
    }
    createDots();

    // 移动图片
    function moveImage(direction = 'next') {
        const nextIndex = direction === 'next' ? (currentIndex + 1) % totalImages : (currentIndex - 1 + totalImages) % totalImages;
        const imagesContainer = document.querySelector('.carousel-images');
        if (nextIndex === 0 && currentIndex === totalImages - 1) {
            // 最后一张图片快速回到第一张
            imagesContainer.style.transition = 'transform 0.3s ease-in-out';
        } else {
            // 其他情况正常速度
            imagesContainer.style.transition = 'transform 0.5s ease-in-out';
        }
        currentIndex = nextIndex;
        const offset = -currentIndex * 100;
        imagesContainer.style.transform = `translateX(${offset}%)`;
        updateDots();
    }

       // 鼠标滚轮切换图片
       document.getElementById('carousel').addEventListener('wheel', function(e) {
        e.preventDefault(); // 禁用默认滚动行为
        if (e.deltaY < 0) moveImage('next');
        else moveImage('prev');
        clearInterval(timerId); // 清除现有的定时器
    });
    // 更新点数指示器
    function updateDots() {
        dots.querySelectorAll('li').forEach((dot, index) => {
            dot.classList.remove('active');
            if (index === currentIndex) {
                dot.classList.add('active');
            }
        });
    }
    // 自动播放
    let timerId = setInterval(() => moveImage('next'), 3000);

    // 初始化显示第一张图片
    updateDots();
});