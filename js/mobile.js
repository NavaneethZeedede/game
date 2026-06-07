import { ui } from './ui.js';

class MobileControls {
    constructor(inputManager) {
        this.input = inputManager;
        this.active = false;
        
        // Joystick positions
        this.joystickActive = false;
        this.joystickStart = { x: 0, y: 0 };
        this.joystickCur = { x: 0, y: 0 };
        this.maxDistance = 50; // pixels
        
        // Touch camera look
        this.lastTouchLook = null;
        
        this.init();
    }
    
    init() {
        // Detect if a mobile user agent is active (avoids enabling touchscreen elements on laptop hybrid screens)
        const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        if (!isMobileUA) return;
        
        this.active = true;
        
        // Create HTML elements for Mobile UI
        this.createMobileLayout();
        this.bindEvents();
    }
    
    createMobileLayout() {
        // Add container style
        const style = document.createElement('style');
        style.innerHTML = `
            #mobile-overlay {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 100;
                pointer-events: none;
                user-select: none;
            }
            .mobile-btn {
                position: absolute;
                pointer-events: auto;
                width: 60px;
                height: 60px;
                background: rgba(255, 255, 255, 0.15);
                border: 2px solid rgba(0, 255, 252, 0.4);
                border-radius: 50%;
                color: #fff;
                font-weight: bold;
                font-size: 0.9rem;
                display: flex;
                align-items: center;
                justify-content: center;
                backdrop-filter: blur(4px);
                box-shadow: 0 0 10px rgba(0, 255, 252, 0.2);
                transition: background 0.1s, border-color 0.1s;
                touch-action: none;
            }
            .mobile-btn:active, .mobile-btn.active {
                background: rgba(0, 255, 252, 0.35);
                border-color: #00fffc;
                box-shadow: 0 0 20px #00fffc;
            }
            #joystick-container {
                position: absolute;
                bottom: 40px;
                left: 40px;
                width: 120px;
                height: 120px;
                background: rgba(255, 255, 255, 0.08);
                border: 2px solid rgba(255, 255, 255, 0.2);
                border-radius: 50%;
                pointer-events: auto;
                touch-action: none;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            #joystick-knob {
                width: 50px;
                height: 50px;
                background: radial-gradient(circle, #00fffc 0%, rgba(0, 255, 252, 0.4) 100%);
                border: 2px solid #00fffc;
                border-radius: 50%;
                box-shadow: 0 0 15px rgba(0, 255, 252, 0.6);
                transition: transform 0.05s ease-out;
            }
            #btn-shoot {
                bottom: 120px;
                right: 40px;
                width: 80px;
                height: 80px;
                font-size: 1.2rem;
                border-color: rgba(255, 0, 85, 0.4);
                box-shadow: 0 0 10px rgba(255, 0, 85, 0.2);
            }
            #btn-shoot:active {
                background: rgba(255, 0, 85, 0.35);
                border-color: #ff0055;
                box-shadow: 0 0 20px #ff0055;
            }
            #btn-aim {
                bottom: 220px;
                right: 60px;
            }
            #btn-interact {
                bottom: 130px;
                right: 140px;
                border-color: rgba(255, 204, 0, 0.4);
            }
            #btn-interact:active {
                border-color: #ffcc00;
                background: rgba(255, 204, 0, 0.3);
            }
            #btn-jump {
                bottom: 40px;
                right: 130px;
            }
            #btn-sprint {
                bottom: 40px;
                right: 210px;
            }
        `;
        document.head.appendChild(style);
        
        const overlay = document.createElement('div');
        overlay.id = 'mobile-overlay';
        overlay.innerHTML = `
            <div id="joystick-container">
                <div id="joystick-knob"></div>
            </div>
            <div id="btn-shoot" class="mobile-btn">FIRE</div>
            <div id="btn-aim" class="mobile-btn">AIM</div>
            <div id="btn-interact" class="mobile-btn">E</div>
            <div id="btn-jump" class="mobile-btn">JUMP</div>
            <div id="btn-sprint" class="mobile-btn">RUN</div>
        `;
        document.body.appendChild(overlay);
        
        this.joystickContainer = document.getElementById('joystick-container');
        this.joystickKnob = document.getElementById('joystick-knob');
        this.btnShoot = document.getElementById('btn-shoot');
        this.btnAim = document.getElementById('btn-aim');
        this.btnInteract = document.getElementById('btn-interact');
        this.btnJump = document.getElementById('btn-jump');
        this.btnSprint = document.getElementById('btn-sprint');
    }
    
    bindEvents() {
        // Joystick Touch Events
        this.joystickContainer.addEventListener('touchstart', (e) => {
            const touch = e.touches[0];
            const rect = this.joystickContainer.getBoundingClientRect();
            this.joystickStart = {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2
            };
            this.joystickActive = true;
            this.handleJoystickMove(touch.clientX, touch.clientY);
        }, { passive: false });
        
        this.joystickContainer.addEventListener('touchmove', (e) => {
            if (!this.joystickActive) return;
            const touch = e.touches[0];
            this.handleJoystickMove(touch.clientX, touch.clientY);
            e.preventDefault();
        }, { passive: false });
        
        const resetJoystick = () => {
            this.joystickActive = false;
            this.joystickKnob.style.transform = 'translate(0px, 0px)';
            this.input.keys.forward = false;
            this.input.keys.backward = false;
            this.input.keys.left = false;
            this.input.keys.right = false;
        };
        
        this.joystickContainer.addEventListener('touchend', resetJoystick);
        this.joystickContainer.addEventListener('touchcancel', resetJoystick);
        
        // Right Side Swipe (Camera Look)
        window.addEventListener('touchstart', (e) => {
            // Find touch on right half of screen
            for (let i = 0; i < e.touches.length; i++) {
                const touch = e.touches[i];
                if (touch.clientX > window.innerWidth / 2) {
                    if (!touch.target.classList.contains('mobile-btn') && !touch.target.closest('#minimap-container')) {
                        this.lastTouchLook = {
                            id: touch.identifier,
                            x: touch.clientX,
                            y: touch.clientY
                        };
                        break;
                    }
                }
            }
        });
        
        window.addEventListener('touchmove', (e) => {
            if (!this.lastTouchLook) return;
            let activeTouch = null;
            for (let i = 0; i < e.touches.length; i++) {
                if (e.touches[i].identifier === this.lastTouchLook.id) {
                    activeTouch = e.touches[i];
                    break;
                }
            }
            
            if (activeTouch) {
                const dx = activeTouch.clientX - this.lastTouchLook.x;
                const dy = activeTouch.clientY - this.lastTouchLook.y;
                
                // Sensitivity multiplier
                this.input.mouse.movementX = dx * 1.5;
                this.input.mouse.movementY = dy * 1.5;
                
                this.lastTouchLook.x = activeTouch.clientX;
                this.lastTouchLook.y = activeTouch.clientY;
            }
        });
        
        const endTouchLook = (e) => {
            if (!this.lastTouchLook) return;
            for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === this.lastTouchLook.id) {
                    this.lastTouchLook = null;
                    break;
                }
            }
        };
        window.addEventListener('touchend', endTouchLook);
        window.addEventListener('touchcancel', endTouchLook);
        
        // Action Buttons
        const bindButton = (btn, keyProp) => {
            btn.addEventListener('touchstart', (e) => {
                this.input.keys[keyProp] = true;
                btn.classList.add('active');
                e.preventDefault();
            });
            btn.addEventListener('touchend', (e) => {
                this.input.keys[keyProp] = false;
                btn.classList.remove('active');
                e.preventDefault();
            });
        };
        
        bindButton(this.btnJump, 'space');
        bindButton(this.btnSprint, 'sprint');
        bindButton(this.btnInteract, 'interact');
        
        this.btnShoot.addEventListener('touchstart', (e) => {
            this.input.mouse.leftDown = true;
            this.btnShoot.classList.add('active');
            e.preventDefault();
        });
        this.btnShoot.addEventListener('touchend', (e) => {
            this.input.mouse.leftDown = false;
            this.btnShoot.classList.remove('active');
            e.preventDefault();
        });
        
        this.btnAim.addEventListener('touchstart', (e) => {
            this.input.mouse.rightDown = !this.input.mouse.rightDown;
            if (this.input.mouse.rightDown) {
                this.btnAim.classList.add('active');
            } else {
                this.btnAim.classList.remove('active');
            }
            e.preventDefault();
        });
    }
    
    handleJoystickMove(clientX, clientY) {
        const dx = clientX - this.joystickStart.x;
        const dy = clientY - this.joystickStart.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        let moveX = dx;
        let moveY = dy;
        
        if (dist > this.maxDistance) {
            moveX = (dx / dist) * this.maxDistance;
            moveY = (dy / dist) * this.maxDistance;
        }
        
        this.joystickKnob.style.transform = `translate(${moveX}px, ${moveY}px)`;
        
        const ratioX = moveX / this.maxDistance;
        const ratioY = moveY / this.maxDistance;
        
        const threshold = 0.25;
        this.input.keys.forward = ratioY < -threshold;
        this.input.keys.backward = ratioY > threshold;
        this.input.keys.left = ratioX < -threshold;
        this.input.keys.right = ratioX > threshold;
    }
}

export { MobileControls };
