import { audio } from './audio.js';

class UIController {
    constructor() {
        this.mainMenu = document.getElementById('main-menu');
        this.hud = document.getElementById('hud');
        this.missionScreen = document.getElementById('mission-screen');
        this.endingScreen = document.getElementById('ending-screen');
        
        this.healthFill = document.getElementById('health-fill');
        this.missionTitle = document.getElementById('mission-title');
        this.missionObjective = document.getElementById('mission-objective');
        
        this.missionStatusText = document.getElementById('mission-status-text');
        this.nextMissionBtn = document.getElementById('next-mission-btn');
        this.retryMissionBtn = document.getElementById('retry-mission-btn');
        
        this.startBtn = document.getElementById('start-btn');
        
        this.damageOverlay = document.getElementById('damage-overlay');
    }

    bindEvents(game) {
        this.startBtn.addEventListener('click', () => {
            audio.resume();
            this.startBtn.blur();
            this.hideScreen(this.mainMenu);
            this.showScreen(this.hud);
            window.focus();
            document.body.focus();
            game.startGame();
        });

        this.nextMissionBtn.addEventListener('click', () => {
            this.nextMissionBtn.blur();
            this.hideScreen(this.missionScreen);
            this.showScreen(this.hud);
            window.focus();
            document.body.focus();
            game.startNextMission();
        });

        this.retryMissionBtn.addEventListener('click', () => {
            this.retryMissionBtn.blur();
            this.hideScreen(this.missionScreen);
            this.showScreen(this.hud);
            window.focus();
            document.body.focus();
            game.retryMission();
        });

        // Setup Character Customization color pickers
        const setupPicker = (pickerId) => {
            const picker = document.getElementById(pickerId);
            if (!picker) return;
            const boxes = picker.querySelectorAll('.color-box');
            boxes.forEach(box => {
                box.addEventListener('click', () => {
                    boxes.forEach(b => b.classList.remove('selected'));
                    box.classList.add('selected');
                    game.applyCustomization();
                });
            });
        };
        setupPicker('hair-picker');
        setupPicker('jacket-picker');
        setupPicker('tshirt-picker');

        // Apply and close button
        const closeBtn = document.getElementById('close-customization-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                closeBtn.blur();
                game.applyCustomization();
                game.closeCustomizationMenu();
                // Request pointer lock back on body
                document.body.requestPointerLock();
            });
        }
    }

    showScreen(screenElement) {
        screenElement.classList.remove('hidden');
        screenElement.classList.add('active');
    }

    hideScreen(screenElement) {
        screenElement.classList.remove('active');
        screenElement.classList.add('hidden');
    }

    updateHealth(current, max) {
        const percent = Math.max(0, (current / max) * 100);
        this.healthFill.style.width = `${percent}%`;
    }

    showDamage() {
        this.damageOverlay.style.opacity = '1';
        setTimeout(() => {
            this.damageOverlay.style.opacity = '0';
        }, 150);
    }

    updateMission(title, objective) {
        this.missionTitle.textContent = title;
        this.missionObjective.textContent = objective;
    }

    showMissionComplete() {
        this.hideScreen(this.hud);
        this.missionStatusText.textContent = 'MISSION COMPLETE';
        this.missionStatusText.style.color = '#00ffcc';
        this.nextMissionBtn.classList.remove('hidden');
        this.retryMissionBtn.classList.add('hidden');
        this.showScreen(this.missionScreen);
    }

    showMissionFailed() {
        this.hideScreen(this.hud);
        this.missionStatusText.textContent = 'MISSION FAILED';
        this.missionStatusText.style.color = '#ff0055';
        this.nextMissionBtn.classList.add('hidden');
        this.retryMissionBtn.classList.remove('hidden');
        this.showScreen(this.missionScreen);
    }

    triggerSecretEnding() {
        this.hideScreen(this.hud);
        this.hideScreen(this.missionScreen);
        this.showScreen(this.endingScreen);
        
        audio.playCinematicMusic();

        const wait = (ms) => new Promise(res => setTimeout(res, ms));

        const sequence = async () => {
            // First lines
            await wait(1000);
            document.getElementById('end-text-1').classList.remove('hidden');
            
            await wait(1500);
            document.getElementById('end-text-2').classList.remove('hidden');
            
            await wait(2000);
            document.getElementById('end-text-2').classList.add('hidden');
            document.getElementById('end-text-3').classList.remove('hidden');

            // Fade to black (it is already black, just clear text)
            await wait(3000);
            document.getElementById('end-text-1').classList.add('hidden');
            document.getElementById('end-text-3').classList.add('hidden');
            
            // After 3 seconds display
            await wait(3000);
            document.getElementById('end-text-4').classList.remove('hidden');
            
            await wait(3000);
            document.getElementById('end-text-4').classList.add('hidden');
            
            // Reveal SPRING SUNSHINE
            const t5 = document.getElementById('end-text-5');
            t5.classList.remove('hidden');
            // Hack to trigger transition
            setTimeout(() => t5.style.opacity = '1', 50);
            
            await wait(4000);
            const t6 = document.getElementById('end-text-6');
            t6.classList.remove('hidden');
            setTimeout(() => t6.style.opacity = '1', 50);
            
            await wait(5000);
            t5.style.opacity = '0';
            t6.style.opacity = '0';
            
            await wait(3000);
            t5.classList.add('hidden');
            t6.classList.add('hidden');
            
            const t7 = document.getElementById('end-text-7');
            t7.classList.remove('hidden');
            setTimeout(() => t7.style.opacity = '1', 50);
            
            const particles = document.getElementById('particles-container');
            particles.classList.remove('hidden');
            this.createParticles();
        };

        sequence();
    }
    
    createParticles() {
        const container = document.getElementById('particles-container');
        for (let i = 0; i < 50; i++) {
            const p = document.createElement('div');
            p.classList.add('particle');
            
            const size = Math.random() * 5 + 2;
            p.style.width = `${size}px`;
            p.style.height = `${size}px`;
            
            p.style.left = `${Math.random() * 100}vw`;
            p.style.animationDuration = `${Math.random() * 3 + 2}s`;
            p.style.animationDelay = `${Math.random() * 2}s`;
            
            // Colors: gold, white, yellow
            const colors = ['#fff', '#ffd700', '#ffeb3b'];
            p.style.background = colors[Math.floor(Math.random() * colors.length)];
            
            container.appendChild(p);
        }
    }
}

export const ui = new UIController();
